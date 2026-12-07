import { v } from "convex/values";

import { internalMutation } from "./_generated/server";

// One-shot cutover back-fill (2026-12-07): avatar URLs were stored as absolute URLs, and the
// host in them has to follow the backend. Two origins show up in the live data: the frozen
// self-hosted box and helpful-sturgeon-546, the cloud standby Convex disabled for a plan
// violation — those 58 rows serve 400s today, so this rewrite also repairs them.
// The blobs were imported into the cloud deployment under the same internalId, so only the
// host in the stored string changes.
const STORAGE_URL = /(https?:\/\/[^/]+)\/api\/storage\/([0-9a-f-]{36})/g;

const rewrite = (value: unknown, target: string): { changed: boolean; value: unknown } => {
  if (typeof value === "string") {
    let changed = false;
    const next = value.replace(STORAGE_URL, (all: string, origin: string, uuid: string) => {
      if (origin === target) return all;
      changed = true;
      return `${target}/api/storage/${uuid}`;
    });
    return { changed, value: next };
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => rewrite(item, target));
    return { changed: items.some((item) => item.changed), value: items.map((item) => item.value) };
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    const next = entries.map(([key, item]) => [key, rewrite(item, target)] as const);
    return {
      changed: next.some(([, item]) => item.changed),
      value: Object.fromEntries(next.map(([key, item]) => [key, item.value])),
    };
  }
  return { changed: false, value };
};

export const rewriteStorageHosts = internalMutation({
  args: { target: v.string() },
  returns: v.object({ patched: v.record(v.string(), v.number()) }),
  handler: async (ctx, { target }) => {
    if (!/^https:\/\/[a-z0-9.-]+\.convex\.cloud$/.test(target)) {
      throw new Error(`Refusing to rewrite storage hosts to ${target}`);
    }

    const patched: Record<string, number> = {};
    for (const table of ["users", "profiles"] as const) {
      let count = 0;
      for await (const row of ctx.db.query(table)) {
        const result = rewrite(row, target);
        if (!result.changed) continue;
        const patch = { ...(result.value as Record<string, unknown>) };
        delete patch._id;
        delete patch._creationTime;
        await ctx.db.patch(row._id, patch);
        count += 1;
      }
      patched[table] = count;
    }
    return { patched };
  },
});
