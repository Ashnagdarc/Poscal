import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sourceAt = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

describe("avatar picker craft rules", () => {
  it("keeps every label at or above the 13px floor", () => {
    const source = sourceAt("src/components/AvatarPicker.tsx");

    expect(source).not.toMatch(/text-xs|text-\[(?:[0-9]|1[0-2])px\]/);
  });

  it("never dims a tile the user can still pick", () => {
    const source = sourceAt("src/components/AvatarPicker.tsx");

    expect(source).not.toContain("pointer-events-none");
    expect(source).not.toContain("opacity-50");
  });

  it("keeps the 20-tile wall off the profile page", () => {
    const source = sourceAt("src/pages/Profile.tsx");

    expect(source).toContain("Change avatar");
    expect(source).toContain("@/components/ui/sheet");
    expect(source).not.toContain("Auto-selected avatar — pick one to keep it");
    expect(source).not.toMatch(/<AvatarPicker[^>]*\/>\s*<\/div>\s*<h2/);
  });

  it("holds the sheet inside the viewport and scrolls the tiles when it cannot", () => {
    const source = sourceAt("src/pages/Profile.tsx");
    const sheet = source.match(/<SheetContent\b[\s\S]*?className="([^"]+)"/);

    expect(sheet?.[1]).toContain("max-h-[");
    expect(sheet?.[1]).toContain("overflow-hidden");
    expect(source).toContain("min-h-0 flex-1 overflow-y-auto");
    expect(source).toMatch(/<SheetContent\s+side="bottom"/);
  });

  it("narrows the sheet to a readable column instead of a desktop-wide wall", () => {
    const source = sourceAt("src/pages/Profile.tsx");
    const sheet = source.match(/<SheetContent\b[\s\S]*?className="([^"]+)"/);

    expect(sheet?.[1]).toMatch(/sm:w-\[min\(\d+rem/);
  });

  it("keeps the selected tick outside the tile's circular clip", () => {
    const source = sourceAt("src/components/AvatarPicker.tsx");
    const tile = source.match(/cn\(\s*"([^"]*aspect-square[^"]*)"/);

    expect(tile?.[1]).toContain("aspect-square");
    expect(tile?.[1]).not.toContain("overflow-hidden");
    expect(source).toMatch(/absolute inset-0 overflow-hidden rounded-full/);
  });
});
