// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const seedUserWithPhoto = async (t: ReturnType<typeof convexTest>) =>
  t.mutation(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      email: `avatar-${Date.now()}-${Math.random()}@example.com`,
      emailVerificationTime: Date.now(),
      name: "Avatar Tester",
      fullName: "Avatar Tester",
      image: "https://lh3.googleusercontent.com/legacy-photo",
      avatarUrl: "https://old.convex.site/storage/legacy-photo",
      pendingAvatarUploadAtMs: null,
    });
    return userId;
  });

describe("preset avatars", () => {
  it("stores the chosen preset and stops serving the uploaded photo", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUserWithPhoto(t);
    const authed = t.withIdentity({ subject: userId });

    await authed.mutation(api.users.setAvatarPreset, { preset: 7 });

    const stored = await t.query(async (ctx) => ctx.db.get(userId));
    expect(stored?.avatarPreset).toBe(7);
    expect(stored?.avatarUrl).toBeNull();
    expect(stored?.image).toBeNull();
  });

  it("refuses a preset that has no bundled file", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUserWithPhoto(t);
    const authed = t.withIdentity({ subject: userId });

    await expect(
      authed.mutation(api.users.setAvatarPreset, { preset: 21 }),
    ).rejects.toThrow(/avatar preset/i);
    await expect(
      authed.mutation(api.users.setAvatarPreset, { preset: 0 }),
    ).rejects.toThrow(/avatar preset/i);
  });

  it("exposes the preset through viewer so every surface agrees", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUserWithPhoto(t);
    const authed = t.withIdentity({ subject: userId });

    await authed.mutation(api.users.setAvatarPreset, { preset: 4 });

    const viewer = await authed.query(api.users.viewer);
    expect(viewer?.avatarPreset).toBe(4);
    expect(viewer?.avatarUrl).toBeNull();
  });

  it("clears the linked profile photo so the pick is what renders", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUserWithPhoto(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("profiles", {
        externalUserId: userId,
        email: "preset-owner@example.com",
        fullName: "Preset Owner",
        role: "user",
        avatarUrl: "https://old.convex.site/storage/legacy-profile-photo",
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      });
    });
    const authed = t.withIdentity({ subject: userId });

    await authed.mutation(api.users.setAvatarPreset, { preset: 5 });

    const profile = await t.query(async (ctx) =>
      ctx.db
        .query("profiles")
        .withIndex("by_external_user_id", (q) => q.eq("externalUserId", userId))
        .first(),
    );
    expect(profile?.avatarUrl).toBeNull();
    const viewer = await authed.query(api.users.viewerProfile);
    expect(viewer?.avatar_url).toBeNull();
    expect(viewer?.avatar_preset).toBe(5);
  });

  it("hands the choice back to auto-selection", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUserWithPhoto(t);
    const authed = t.withIdentity({ subject: userId });

    await authed.mutation(api.users.setAvatarPreset, { preset: 3 });
    await authed.mutation(api.users.setAvatarPreset, { preset: null });

    const viewer = await authed.query(api.users.viewer);
    expect(viewer?.avatarPreset ?? null).toBeNull();
  });

  it("refuses to start or finish an avatar upload", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUserWithPhoto(t);
    const authed = t.withIdentity({ subject: userId });
    const storageId = await t.run(
      async (ctx) => ctx.storage.store(new Blob(["avatar"])),
    );

    await expect(
      authed.mutation(api.users.generateUploadUrl, {}),
    ).rejects.toThrow(/uploads are disabled/i);
    await expect(
      authed.mutation(api.users.saveAvatar, { storageId }),
    ).rejects.toThrow(/uploads are disabled/i);
  });
});
