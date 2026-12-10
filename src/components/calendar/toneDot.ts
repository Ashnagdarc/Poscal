import type { ImpactTone } from "@/lib/calendarRelease";

/** One dot per impact tone, shared by the card and the list so a colour never means two things. */
export const toneDotClass = (tone: ImpactTone) => {
  switch (tone) {
    case "high":
      return "bg-destructive";
    case "medium":
      return "bg-impact-medium";
    case "holiday":
      return "bg-impact-holiday";
    case "low":
      return "bg-muted-foreground/50";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
};
