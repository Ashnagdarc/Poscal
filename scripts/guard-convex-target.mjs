import { pathToFileURL } from "node:url";

// Cutover 2026-12-08: production moved to the poscal-hq team in US East. US deployments carry no
// region segment in the hostname, unlike the eu-west-1 box this replaced, so these hosts are
// built differently from the pre-cutover ones.
// tangible-cricket-414 stays warm as the rollback source. It is no longer an approved target, so
// a build naming it falls into the unknown-host rejection below.
export const PRODUCTION_DEPLOYMENT = "decisive-kudu-477";
export const PRODUCTION_URL = `https://${PRODUCTION_DEPLOYMENT}.convex.cloud`;
export const PRODUCTION_SITE_URL = `https://${PRODUCTION_DEPLOYMENT}.convex.site`;
export const LEGACY_SELF_HOSTED_URL = "https://convex.poscalfx.com";

const READ_ONLY_ACTIONS = new Set(["export", "run"]);

const normalizeUrl = (value) => {
  const url = new URL(value);
  url.pathname = url.pathname.replace(/\/$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
};

const readOption = (args, name) => {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} requires a value`);
  }
  return value;
};

// `CONVEX_DEPLOY_KEY` is "<type>:<deployment>|<secret>", `CONVEX_DEPLOYMENT` "<type>:<deployment>".
const cloudDeployment = (env) => {
  const raw = (env.CONVEX_DEPLOY_KEY ?? env.CONVEX_DEPLOYMENT ?? "").trim();
  if (!raw) return "";
  return raw.split("|")[0].split(":").pop() ?? "";
};

const selfHostedUrl = (env) => env.CONVEX_SELF_HOSTED_URL?.trim() ?? "";

export const assertConvexTarget = ({ action, target, env = process.env }) => {
  if (!new Set(["build", "deploy", "export", "import", "run"]).has(action)) {
    throw new Error(`Unsupported Convex action: ${action}`);
  }
  if (!new Set(["development", "staging", "production"]).has(target)) {
    throw new Error(`Unsupported Convex target: ${target}`);
  }

  if (action === "build") {
    const url = env.VITE_CONVEX_URL?.trim();
    if (!url) throw new Error("VITE_CONVEX_URL is required");
    if (normalizeUrl(url) === LEGACY_SELF_HOSTED_URL) {
      throw new Error(
        `${LEGACY_SELF_HOSTED_URL} is the frozen rollback backend; build against ${PRODUCTION_URL}`,
      );
    }
    if (target === "production") {
      if (normalizeUrl(url) !== PRODUCTION_URL) {
        throw new Error(`Production build must target ${PRODUCTION_URL}`);
      }
      const site = env.VITE_CONVEX_SITE_URL?.trim();
      if (site && normalizeUrl(site) !== PRODUCTION_SITE_URL) {
        throw new Error(`Production build must target site ${PRODUCTION_SITE_URL}`);
      }
      return { action, target, url: normalizeUrl(url) };
    }
    if (normalizeUrl(url) === PRODUCTION_URL) {
      throw new Error(`${target} must never target the production Convex deployment`);
    }
    return { action, target, url: normalizeUrl(url) };
  }

  const deployment = cloudDeployment(env);
  if (deployment) {
    if (target === "production" && deployment !== PRODUCTION_DEPLOYMENT) {
      throw new Error(
        `Production ${action} must target ${PRODUCTION_DEPLOYMENT}, got ${deployment}`,
      );
    }
    if (target !== "production" && deployment === PRODUCTION_DEPLOYMENT) {
      throw new Error(`${target} must never target the production Convex deployment`);
    }
    if (target === "production") {
      const expected = `${action}:${PRODUCTION_DEPLOYMENT}`;
      if (env.POSCAL_PRODUCTION_APPROVAL !== expected) {
        throw new Error(`Production ${action} requires POSCAL_PRODUCTION_APPROVAL=${expected}`);
      }
    }
    return { action, target, url: `cloud:${deployment}` };
  }

  const url = selfHostedUrl(env);
  if (!url) throw new Error("CONVEX_DEPLOY_KEY or CONVEX_SELF_HOSTED_URL is required");
  if (normalizeUrl(url) === PRODUCTION_URL) {
    throw new Error(`${target} must never target the production Convex deployment`);
  }
  if (normalizeUrl(url) === LEGACY_SELF_HOSTED_URL) {
    // Rollback source: it keeps its data, and stays readable for backups and
    // comparison, but it must never receive code or imported rows again.
    if (target !== "production") {
      throw new Error(`${target} must never target the frozen self-hosted production backend`);
    }
    if (!READ_ONLY_ACTIONS.has(action)) {
      throw new Error(
        `The self-hosted backend is frozen: ${action} against ${LEGACY_SELF_HOSTED_URL} is prohibited`,
      );
    }
    if (!env.CONVEX_SELF_HOSTED_ADMIN_KEY?.trim()) {
      throw new Error("CONVEX_SELF_HOSTED_ADMIN_KEY is required");
    }
    const expected = `${action}:${new URL(url).hostname}`;
    if (env.POSCAL_PRODUCTION_APPROVAL !== expected) {
      throw new Error(`Production ${action} requires POSCAL_PRODUCTION_APPROVAL=${expected}`);
    }
    return { action, target, url: normalizeUrl(url) };
  }
  if (!env.CONVEX_SELF_HOSTED_ADMIN_KEY?.trim()) {
    throw new Error("CONVEX_SELF_HOSTED_ADMIN_KEY is required");
  }
  if (target === "staging") {
    const configuredStagingUrl = env.POSCAL_STAGING_CONVEX_URL?.trim();
    if (configuredStagingUrl) {
      if (normalizeUrl(url) !== normalizeUrl(configuredStagingUrl)) {
        throw new Error("Staging target does not match POSCAL_STAGING_CONVEX_URL");
      }
    } else if (!new URL(url).hostname.toLowerCase().includes("staging")) {
      throw new Error(
        "Staging hostname must contain 'staging' or match POSCAL_STAGING_CONVEX_URL",
      );
    }
  }
  if (target === "production") {
    throw new Error(`Production ${action} must target ${PRODUCTION_DEPLOYMENT} on Convex Cloud`);
  }
  return { action, target, url: normalizeUrl(url) };
};

const main = () => {
  const args = process.argv.slice(2);
  const action = readOption(args, "--action");
  const target = readOption(args, "--target");
  if (!action || !target) {
    throw new Error("Usage: guard-convex-target --action <action> --target <target>");
  }
  const result = assertConvexTarget({ action, target });
  console.log(`[convex-guard] approved ${result.action} target: ${result.target} (${result.url})`);
};

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  try {
    main();
  } catch (error) {
    console.error(`[convex-guard] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
