import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const CLOUD = "https://decisive-kudu-477.convex.cloud";
const CLOUD_SITE = "https://decisive-kudu-477.convex.site";
const DEPLOYMENT = "decisive-kudu-477";
const PREVIOUS_CLOUD = "https://tangible-cricket-414.eu-west-1.convex.cloud";
const SELF_HOSTED = "https://convex.poscalfx.com";

const runGuard = (
  env: NodeJS.ProcessEnv,
  action = "deploy",
  target = "staging",
): ReturnType<typeof spawnSync> =>
  spawnSync(
    process.execPath,
    ["scripts/guard-convex-target.mjs", "--action", action, "--target", target],
    {
      cwd: process.cwd(),
      env: { PATH: process.env.PATH, ...env },
      encoding: "utf8",
    },
  );

describe("Convex deployment target guard", () => {
  it("allows the isolated self-hosted staging target", () => {
    const result = runGuard({
      CONVEX_SELF_HOSTED_URL: "https://convex-staging.poscalfx.com",
      CONVEX_SELF_HOSTED_ADMIN_KEY: "test-only",
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("approved deploy target: staging");
  });

  it("allows a production frontend build against the cloud deployment", () => {
    const result = runGuard(
      { VITE_CONVEX_URL: CLOUD, VITE_CONVEX_SITE_URL: CLOUD_SITE },
      "build",
      "production",
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(CLOUD);
  });

  it("rejects a production build that still points at the frozen self-hosted backend", () => {
    const result = runGuard({ VITE_CONVEX_URL: SELF_HOSTED }, "build", "production");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("frozen rollback backend");
  });

  it("rejects a production build pointing at an unknown host", () => {
    const result = runGuard(
      { VITE_CONVEX_URL: "https://somewhere-else.convex.cloud" },
      "build",
      "production",
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Production build must target ${CLOUD}`);
  });

  it("rejects a production build still pointing at the previous cloud deployment", () => {
    const result = runGuard({ VITE_CONVEX_URL: PREVIOUS_CLOUD }, "build", "production");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Production build must target ${CLOUD}`);
  });

  it("rejects a production site host mismatch", () => {
    const result = runGuard(
      { VITE_CONVEX_URL: CLOUD, VITE_CONVEX_SITE_URL: SELF_HOSTED.replace("convex.", "convex-http.") },
      "build",
      "production",
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Production build must target site ${CLOUD_SITE}`);
  });

  it("keeps staging builds off the production deployment", () => {
    const result = runGuard({ VITE_CONVEX_URL: CLOUD }, "build", "staging");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("must never target the production Convex deployment");
  });

  it("requires an action-scoped approval for a cloud production deploy", () => {
    const missingApproval = runGuard(
      { CONVEX_DEPLOY_KEY: `prod:${DEPLOYMENT}|secret` },
      "deploy",
      "production",
    );
    const approved = runGuard(
      {
        CONVEX_DEPLOY_KEY: `prod:${DEPLOYMENT}|secret`,
        POSCAL_PRODUCTION_APPROVAL: `deploy:${DEPLOYMENT}`,
      },
      "deploy",
      "production",
    );

    expect(missingApproval.status).toBe(1);
    expect(missingApproval.stderr).toContain(`POSCAL_PRODUCTION_APPROVAL=deploy:${DEPLOYMENT}`);
    expect(approved.status).toBe(0);
    expect(approved.stdout).toContain(`approved deploy target: production (cloud:${DEPLOYMENT})`);
  });

  it("rejects a production deploy aimed at another cloud deployment", () => {
    const result = runGuard(
      {
        CONVEX_DEPLOY_KEY: "prod:energetic-stork-182|secret",
        POSCAL_PRODUCTION_APPROVAL: `deploy:${DEPLOYMENT}`,
      },
      "deploy",
      "production",
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`Production deploy must target ${DEPLOYMENT}`);
  });

  it("freezes the self-hosted backend against code and data writes", () => {
    const env = {
      CONVEX_SELF_HOSTED_URL: SELF_HOSTED,
      CONVEX_SELF_HOSTED_ADMIN_KEY: "test-only",
      POSCAL_PRODUCTION_APPROVAL: `deploy:${new URL(SELF_HOSTED).hostname}`,
    };

    expect(runGuard(env, "deploy", "production").status).toBe(1);
    expect(runGuard(env, "import", "production").status).toBe(1);
    expect(runGuard(env, "deploy", "staging").status).toBe(1);
    const blocked = runGuard(env, "deploy", "production");
    expect(blocked.stderr).toContain("The self-hosted backend is frozen");
  });

  it("still allows approved read-only verification against the frozen backend", () => {
    const hostname = new URL(SELF_HOSTED).hostname;
    const withoutApproval = runGuard(
      {
        CONVEX_SELF_HOSTED_URL: SELF_HOSTED,
        CONVEX_SELF_HOSTED_ADMIN_KEY: "test-only",
      },
      "export",
      "production",
    );
    const approved = runGuard(
      {
        CONVEX_SELF_HOSTED_URL: SELF_HOSTED,
        CONVEX_SELF_HOSTED_ADMIN_KEY: "test-only",
        POSCAL_PRODUCTION_APPROVAL: `export:${hostname}`,
      },
      "export",
      "production",
    );

    expect(withoutApproval.status).toBe(1);
    expect(withoutApproval.stderr).toContain(`POSCAL_PRODUCTION_APPROVAL=export:${hostname}`);
    expect(approved.status).toBe(0);
  });

  it("requires a target selection before any Convex command", () => {
    expect(runGuard({ CONVEX_SELF_HOSTED_ADMIN_KEY: "test-only" }, "deploy", "staging").status).toBe(1);
    expect(runGuard({}, "build", "production").status).toBe(1);
  });
});
