import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(process.cwd(), "src/pages/News.tsx"), "utf8");

describe("calendar glance craft rules", () => {
  it("keeps every label at or above the 13px floor", () => {
    expect(source).not.toMatch(/text-xs|text-\[(?:[0-9]|1[0-2])px\]/);
  });

  it("leaves a released figure readable and tappable", () => {
    expect(source).not.toContain("pointer-events-none");
    expect(source).not.toContain("opacity-50");
  });
});
