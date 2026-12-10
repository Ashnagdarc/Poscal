import { describe, expect, it } from "vitest";

import {
  AVATAR_COUNT,
  avatarSrcFor,
  autoAvatarIndex,
  isAvatarPreset,
} from "../../shared/avatars";

describe("preset avatars", () => {
  it("gives the same user the same avatar on every call", () => {
    const first = autoAvatarIndex("ks7dfky11xc9333z9qxyv5z7ss8a9jw6");
    const afterReload = autoAvatarIndex("ks7dfky11xc9333z9qxyv5z7ss8a9jw6");

    expect(afterReload).toBe(first);
  });

  it("keeps every auto-selected index inside the shipped set", () => {
    const ids = Array.from({ length: 500 }, (_, i) => `user${i}id`);

    for (const id of ids) {
      const index = autoAvatarIndex(id);
      expect(Number.isInteger(index)).toBe(true);
      expect(index).toBeGreaterThanOrEqual(1);
      expect(index).toBeLessThanOrEqual(AVATAR_COUNT);
    }
  });

  it("spreads users across the set instead of piling onto one avatar", () => {
    const ids = Array.from({ length: 500 }, (_, i) => `user${i}id`);
    const distinct = new Set(ids.map(autoAvatarIndex));

    expect(distinct.size).toBeGreaterThan(AVATAR_COUNT / 2);
  });

  it("accepts only whole presets that exist", () => {
    expect(isAvatarPreset(1)).toBe(true);
    expect(isAvatarPreset(AVATAR_COUNT)).toBe(true);
    expect(isAvatarPreset(0)).toBe(false);
    expect(isAvatarPreset(AVATAR_COUNT + 1)).toBe(false);
    expect(isAvatarPreset(7.5)).toBe(false);
    expect(isAvatarPreset(null)).toBe(false);
    expect(isAvatarPreset("3")).toBe(false);
  });

  it("names the bundled file for a preset", () => {
    expect(avatarSrcFor(7)).toBe("/avatars/a07.png");
    expect(avatarSrcFor(AVATAR_COUNT)).toBe("/avatars/a20.png");
  });
});
