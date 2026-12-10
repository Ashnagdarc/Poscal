#!/usr/bin/env node
// Builds a Convex snapshot-import ZIP from a per-table dump (scripts/poscal-convex-dump.mjs)
// plus the storage blobs and pinned table ids carried by an older importable archive.
// Table ids must be reused from the base archive: ids are allocated at import time, so a
// fresh registry would renumber tables and orphan any _storage references.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  process.env.POSCAL_BACKUPS_DIR ??
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "poscal-backups"),
);
const DUMP = process.env.POSCAL_DUMP_DIR ?? path.join(ROOT, "dump-2026-12-07");
const BASE_ZIP = process.env.POSCAL_BASE_ZIP ?? path.join(ROOT, "poscal-convex-2026-10-19.zip");
const WORK = process.env.POSCAL_WORK_DIR ?? path.join(ROOT, "work-2026-12-07");
const OUT = process.env.POSCAL_ARCHIVE_OUT ?? path.join(ROOT, "poscal-convex-2026-12-07.zip");
const EXTS = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
// A blob lives on whichever Convex deployment last served it: everything written after the
// 2026-12-07 cutover is on the live cloud box, and older rows may still name the frozen
// self-hosted rollback box. Exact hosts only, so a stray URL in dumped data can't turn this
// into a fetch of somewhere arbitrary.
const ALLOWED_BLOB_HOSTS = new Set([
  "tangible-cricket-414.eu-west-1.convex.cloud",
  "convex.poscalfx.com",
  "convex-http.poscalfx.com",
]);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("base64");
const readJsonl = (file) =>
  fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const writeJsonl = (file, rows) =>
  fs.writeFileSync(
    file,
    rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : ""),
  );

fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(WORK, { recursive: true });
const stage = (t) => {
  const d = path.join(WORK, t);
  fs.mkdirSync(d, { recursive: true });
  return d;
};

// 1. Table directories straight from the dump.
const tables = fs
  .readdirSync(DUMP, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(DUMP, e.name, "documents.jsonl")))
  .map((e) => e.name)
  .sort();
let rows = 0;
for (const table of tables) {
  const src = path.join(DUMP, table, "documents.jsonl");
  fs.copyFileSync(src, path.join(stage(table), "documents.jsonl"));
  rows += readJsonl(src).length;
}
console.log(`tables from dump: ${tables.length} (${rows} rows)`);

// 2. Table registry: base ids win, unseen tables get the next free id.
const base = "/tmp/poscal-base-inspect";
fs.rmSync(base, { recursive: true, force: true });
fs.mkdirSync(base, { recursive: true });
execFileSync("unzip", ["-o", "-q", BASE_ZIP, "-d", base]);
const baseTables = readJsonl(path.join(base, "_tables", "documents.jsonl"));
const idByName = new Map(baseTables.map((t) => [t.name, t.id]));
let nextId = Math.max(...baseTables.map((t) => t.id)) + 1;
const registry = tables.map((name) => {
  const id = idByName.get(name) ?? nextId++;
  return { name, id };
});
writeJsonl(path.join(stage("_tables"), "documents.jsonl"), registry.sort((a, b) => a.id - b.id));
const dropped = baseTables.filter((t) => !tables.includes(t.name)).map((t) => t.name);
const added = registry.filter((t) => !idByName.has(t.name));
console.log(
  `registry: ${registry.length} tables | reused ${baseTables.length - dropped.length} ids | ` +
    `added ${added.map((t) => `${t.name}:${t.id}`).join(",") || "none"} | ` +
    `dropped ${dropped.join(",") || "none"}`,
);

// 3. Storage: base blobs, then any ids referenced by the dump but absent from it.
const stageStorage = stage("_storage");
const baseRows = readJsonl(path.join(base, "_storage", "documents.jsonl"));
for (const row of baseRows) {
  const match = fs
    .readdirSync(path.join(base, "_storage"))
    .find((f) => f.split(".")[0] === row._id);
  if (!match) throw new Error(`base archive has no blob for ${row._id}`);
  fs.copyFileSync(path.join(base, "_storage", match), path.join(stageStorage, match));
}
// Self-check: the hash we compute must match how the base archive stores sha256.
const probe = baseRows[0];
const probeDigest = sha256(
  fs.readFileSync(
    path.join(stageStorage, fs.readdirSync(stageStorage).find((f) => f.startsWith(probe._id))),
  ),
);
if (probeDigest !== probe.sha256)
  throw new Error(`sha256 method mismatch: ${probeDigest} vs ${probe.sha256}`);
console.log(`base storage: ${baseRows.length} blobs (sha256 method verified)`);

const byId = new Map(baseRows.map((r) => [r._id, r]));
const refs = new Map();
for (const table of tables) {
  for (const doc of readJsonl(path.join(DUMP, table, "documents.jsonl"))) {
    for (const [key, value] of Object.entries(doc)) {
      if (!key.endsWith("StorageId") || typeof value !== "string") continue;
      const url = doc[key.slice(0, -"StorageId".length) + "Url"];
      if (url && !refs.has(value)) refs.set(value, { url, table, creationTime: doc._creationTime });
    }
  }
}
// Proves the stored url uuid is the row's internalId, which is what synthesised rows rely on.
const uuidOf = (url) => url.match(/\/api\/storage\/([0-9a-f-]{36})/)?.[1];
const badIds = [...refs].filter(([id, r]) => byId.has(id) && uuidOf(r.url) !== byId.get(id).internalId);
if (badIds.length)
  throw new Error(`url uuid != internalId for ${badIds.length} ids, e.g. ${badIds[0][0]}`);
console.log(`url uuid matches internalId for ${[...refs.keys()].filter((i) => byId.has(i)).length} shared blobs`);
const missing = [...refs.keys()].filter((id) => !byId.has(id));
console.log(`storage ids referenced: ${refs.size} | unavailable in base: ${missing.length}`);
const extra = baseRows.filter((r) => !refs.has(r._id)).length;
if (extra) console.log(`base blobs no longer referenced: ${extra} (kept)`);

let downloaded = 0;
for (const id of missing) {
  const { url, table, creationTime } = refs.get(id);
  const uuid = url.match(/\/api\/storage\/([0-9a-f-]{36})/)?.[1];
  if (!uuid) throw new Error(`${table} ${id}: ${url} has no storage uuid`);
  const source = new URL(url);
  if (!ALLOWED_BLOB_HOSTS.has(source.hostname))
    throw new Error(`${table} ${id}: refusing to fetch foreign host ${source.hostname}`);
  const res = await fetch(`${source.origin}/api/storage/${uuid}`);
  if (!res.ok) throw new Error(`${table} ${id}: fetch ${res.status} from ${source.origin}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const contentType = (res.headers.get("content-type") ?? "application/octet-stream").split(";")[0];
  const ext = EXTS[contentType];
  if (!ext) throw new Error(`${table} ${id}: unsupported content type ${contentType}`);
  fs.writeFileSync(path.join(stageStorage, `${id}.${ext}`), bytes);
  baseRows.push({
    _id: id,
    _creationTime: creationTime ?? Date.now(),
    sha256: sha256(bytes),
    size: bytes.length,
    contentType,
    internalId: uuid,
  });
  downloaded += 1;
  console.log(`  fetched ${id} ${contentType} ${bytes.length}B`);
}
writeJsonl(path.join(stageStorage, "documents.jsonl"), baseRows);
console.log(`storage staged: ${baseRows.length} rows / ${fs.readdirSync(stageStorage).length - 1} blobs`);

if (fs.existsSync(path.join(base, "README.md")))
  fs.copyFileSync(path.join(base, "README.md"), path.join(WORK, "README.md"));

// Validate before shipping: a stray blank line makes `convex import` fail mid-run.
for (const table of [...tables, "_tables", "_storage"]) {
  const file = path.join(WORK, table, "documents.jsonl");
  const text = fs.readFileSync(file, "utf8");
  if (!text) continue;
  const lines = text.split("\n");
  if (lines.pop() !== "") throw new Error(`${table}: no trailing newline`);
  lines.forEach((l, i) => {
    if (l === "") throw new Error(`${table}: blank line at row ${i}`);
    JSON.parse(l);
  });
}
console.log("jsonl validated: every line parses, no blank lines");

// 4. Zip; `zip` stores no absolute paths so the archive stays portable to `convex import`.
fs.rmSync(OUT, { force: true });
execFileSync("zip", ["-r", "-q", OUT, "."], { cwd: WORK });
console.log(`wrote ${OUT} (${(fs.statSync(OUT).size / 1048576).toFixed(2)} MB)`);
execFileSync("sh", ["-c", `unzip -t "${OUT}" | tail -1`], { stdio: "inherit" });
