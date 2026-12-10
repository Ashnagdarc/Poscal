import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sourceAt = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

const page = sourceAt("src/pages/News.tsx");
const hero = sourceAt("src/components/calendar/CalendarHeroCard.tsx");

describe("calendar glance craft rules", () => {
  it("keeps every label at or above the 13px floor", () => {
    for (const source of [page, hero]) {
      expect(source).not.toMatch(/text-xs|text-\[(?:[0-9]|1[0-2])px\]/);
    }
  });

  it("leaves a released figure readable and tappable", () => {
    expect(page).not.toContain("pointer-events-none");
    expect(page).not.toContain("opacity-50");
  });

  it("keeps the elevated hero card readable at label size", () => {
    expect(hero).toContain('className="rounded-[1.75rem] bg-card');
    expect(hero).not.toContain("text-muted-foreground");
  });

  it("gives the hero one headline instead of an eyebrow above it", () => {
    expect(hero).not.toMatch(/uppercase tracking-\[/);
    expect(hero).toMatch(/<h2[^>]*>\s*\{event\.event\}/);
  });
});
