import type { ImpactTone } from "@/lib/calendarRelease";

/** One dot per impact tone, shared by the card and the list so a colour never means two things. */
export const toneDotClass = (tone: ImpactTone) => {
  switch (tone) {
    case "high":
      return "bg-destructive";
    case "medium":
      return "bg-amber-500";
    case "holiday":
      return "bg-sky-500";
    case "low":
      return "bg-muted-foreground/50";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
};
