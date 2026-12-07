#!/usr/bin/env node
// Rewrites a CLI-printed dump into the exact number encoding `convex export` uses.
//
// Why this is needed: the CLI's value printer renders a float64 whose shortest form is
// integral as a bare integer (`1`), and `convex import` reads a bare integer as int64.
// Every `v.number()` field in convex/schema.ts is float64, and the schema declares no
// v.int64()/v.bytes(), so every numeric value must be written with a decimal point or
// the imported data violates the schema once code is deployed. The printer also escapes
// some float64s as {"$float":"<base64 float64 LE>"}; those decode back to the exact double.
//
// --verify-oct19 feeds the official Oct 19 export through the writer and requires
// byte-identical output, which proves the writer matches Convex's own encoder.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  process.env.POSCAL_BACKUPS_DIR ??
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "poscal-backups"),
);
const DUMP = process.env.POSCAL_DUMP_DIR ?? path.join(ROOT, "dump-2026-12-07");
const OUT_DIR = process.env.POSCAL_NORMALIZED_DIR ?? path.join(ROOT, "dump-2026-12-07-f64");

const esc = JSON.stringify;

function numberToken(value) {
  if (typeof value === "bigint") throw new Error(`int64 value ${value} unexpected`);
  if (!Number.isFinite(value)) throw new Error(`non-finite number ${value}`);
  let text = String(value);
  // Keep the text a plain decimal so the importer cannot mistake it for an int64, and so
  // exponent notation (1e+21) never reaches the file.
  if (text.includes("e") || text.includes("E"))
    throw new Error(`exponential form ${text} needs explicit handling`);
  if (!text.includes(".")) {
    if (Object.is(value, -0)) text = "-0.0";
    else text = `${text}.0`;
  }
  return text;
}

function write(value, keyOrder) {
  if (value === null) return "null";
  switch (typeof value) {
    case "number":
      return numberToken(value);
    case "string":
      return esc(value);
    case "boolean":
      return String(value);
  }
  if (Array.isArray(value))
    return `[${value.map((v) => (v === undefined ? "null" : write(v))).join(",")}]`;
  if (typeof value !== "object") throw new Error(`unsupported type ${typeof value}`);
  const keys = keyOrder ?? Object.keys(value);
  return `{${keys.map((k) => `${esc(k)}:${write(value[k])}`).join(",")}}`;
}

// Preserves each object's original key order; documents.jsonl is compared byte-wise.
function line(value) {
  const seen = new Map();
  const collect = (v) => {
    if (Array.isArray(v)) return v.forEach(collect);
    if (v && typeof v === "object") {
      seen.set(v, Object.keys(v));
      Object.values(v).forEach(collect);
    }
  };
  collect(value);
  return write(value, seen.get(value));
}

function decodeFloat(value) {
  const bytes = Buffer.from(value, "base64");
  if (bytes.length !== 8) throw new Error(`$float has ${bytes.length} bytes`);
  return new DataView(bytes.buffer, bytes.byteOffset, 8).getFloat64(0, true);
}

// Recurses on raw text so {"$float":...} is caught even when a doc legitimately has a
// sibling key, then hands off to the object walk.
function repair(raw) {
  const revived = raw.replace(
    /\{"\$float":"([^"]+)"\}/g,
    (_, b64) => String(decodeFloat(b64)),
  );
  return JSON.parse(revived);
}

// Zero-row tables must stay zero bytes: a lone newline makes the importer expect a row.
const normalizeText = (raw) => {
  const rows = raw.split("\n").filter(Boolean).map((l) => line(repair(l)));
  return rows.length ? rows.join("\n") + "\n" : "";
};

if (process.argv.includes("--verify-oct19")) {
  const base = process.env.POSCAL_BASE_ZIP ?? path.join(ROOT, "poscal-convex-2026-10-19.zip");
  const dir = "/tmp/poscal-verify";
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const { execSync } = await import("node:child_process");
  execSync(`unzip -o -q "${base}" -d "${dir}"`);
  let files = 0;
  let rows = 0;
  for (const table of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!table.isDirectory() || table.name.startsWith("_")) continue;
    const file = path.join(dir, table.name, "documents.jsonl");
    if (!fs.existsSync(file) || fs.statSync(file).size === 0) continue;
    const original = fs.readFileSync(file, "utf8");
    const roundTripped = normalizeText(original);
    rows += original.split("\n").filter(Boolean).length;
    if (roundTripped === original) {
      files += 1;
      continue;
    }
    const a = original.split("\n");
    const b = roundTripped.split("\n");
    const at = a.findIndex((l, i) => l !== b[i]);
    throw new Error(
      `${table.name}: row ${at} differs\n  official: ${a[at]?.slice(0, 200)}\n  ours:     ${b[at]?.slice(0, 200)}`,
    );
  }
  console.log(`verify-oct19: ${files} files / ${rows} rows reproduced byte-for-byte`);
  process.exit(0);
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
let totalRows = 0;
let floatDecodes = 0;
for (const table of fs.readdirSync(DUMP, { withFileTypes: true })) {
  if (!table.isDirectory()) continue;
  const src = path.join(DUMP, table.name, "documents.jsonl");
  if (!fs.existsSync(src)) continue;
  const raw = fs.readFileSync(src, "utf8");
  floatDecodes += (raw.match(/\{"\$float"/g) ?? []).length;
  const out = normalizeText(raw);
  fs.mkdirSync(path.join(OUT_DIR, table.name), { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, table.name, "documents.jsonl"), out);
  totalRows += out.split("\n").filter(Boolean).length;
}
console.log(
  `normalized ${totalRows} rows into ${OUT_DIR} | decoded ${floatDecodes} $float values`,
);
