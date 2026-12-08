#!/usr/bin/env node
// Copies named Convex env vars between two deployments without ever printing a value,
// and verifies the copy by comparing digests on both sides.
// Values move through a 0600 temp file and `--from-file` so they never enter argv or logs.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : process.argv[i + 1];
};
const FROM = arg("--from", ".env.selfhosted");
const TO = arg("--to", ".env.convex-eu-new");
// Send-capable secrets stay off a dark standby: its crons re-enqueue alerts from imported
// subscriptions, and only a missing Brevo/VAPID key keeps those sends inert.
const DEFAULT_HOLD_BACK = ["BREVO_API_KEY", "VAPID_PRIVATE_KEY"];
const except = new Set(
  (arg("--except", DEFAULT_HOLD_BACK.join(",")))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
const only = arg("--only", "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
// The 2026-12-08 move copies from the eu-west-1 box, so both ends of the rewrite name that
// transition. Only CONVEX_SITE_URL carries the old backend host; SITE_URL and PRO_APP_ORIGIN are
// the user-facing app origin and must stay https://poscalfx.com.
const rewriteTarget = arg("--rewrite-target", "https://decisive-kudu-477.convex.site");
const rewriteOld = arg("--rewrite-old", "https://tangible-cricket-414.eu-west-1.convex.site");
// PRO_APP_ORIGIN is the user-facing app origin, not the backend, so it must not be rewritten.
const NO_REWRITE = new Set(["PRO_APP_ORIGIN", "JWKS", "JWT_PRIVATE_KEY", "VAPID_SUBJECT"]);

const env = (file) => ["--env-file", path.resolve(file)];
const get = (file, name) => {
  try {
    return execFileSync("npx", ["convex", "env", "get", name, ...env(file)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return null;
  }
};
const digest = (v) => createHash("sha256").update(v).digest("hex").slice(0, 12);

const names = (
  only.length
    ? only
    : execFileSync("npx", ["convex", "env", "list", "--names-only", ...env(FROM)], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      })
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("-") && !l.includes(" "))
).filter((n) => !except.has(n));

const tmp = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "poscal-env-"));
let copied = 0;
let mismatch = 0;
try {
  for (const name of names) {
    const raw = get(FROM, name);
    if (raw === null) {
      console.log(`skip ${name}: not set on source`);
      continue;
    }
    let value = raw.endsWith("\n") ? raw.slice(0, -1) : raw;
    let rewritten = false;
    if (!NO_REWRITE.has(name) && value.includes(rewriteOld)) {
      value = value.split(rewriteOld).join(rewriteTarget);
      rewritten = true;
    }
    const file = path.join(tmp, name);
    fs.writeFileSync(file, value, { mode: 0o600 });
    execFileSync("npx", ["convex", "env", "set", name, "--from-file", file, ...env(TO)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    fs.rmSync(file, { force: true });
    const onTargetRaw = get(TO, name);
    const onTarget = onTargetRaw?.replace(/\n$/, "");
    const ok = onTarget !== undefined && onTarget !== null && digest(onTarget) === digest(value);
    if (!ok) mismatch += 1;
    copied += 1;
    console.log(
      `${ok ? "ok" : "MISMATCH"} ${name} len=${value.length} sha=${digest(value)}${rewritten ? " (host rewritten)" : ""}`,
    );
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(
  `copied ${copied} of ${names.length} vars to ${TO}, mismatches=${mismatch}, held back=${[...except].join(",") || "none"}`,
);
if (mismatch) process.exit(1);
