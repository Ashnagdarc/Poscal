import { describe, expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RingWatermark } from "@/components/poscal/ring-watermark";
import { HatchFill } from "@/components/poscal/hatch-fill";
import { HeroCard } from "@/components/poscal/hero-card";
import { GhostBarChart } from "@/components/poscal/ghost-bar-chart";
import { AreaTrend } from "@/components/poscal/area-trend";

describe("RingWatermark", () => {
  it("is decorative and anchored to a corner", () => {
    const { container } = render(<RingWatermark anchor="top-left" />);
    const node = container.firstChild as HTMLElement;
    expect(node).toHaveAttribute("aria-hidden", "true");
    expect(node.style.backgroundImage).toContain("circle at 0% 0%");
  });
});

describe("HatchFill", () => {
  it("paints diagonal stripes from a token", () => {
    const { container } = render(<HatchFill colorVar="--mint" gap={8} />);
    const node = container.firstChild as HTMLElement;
    expect(node.style.backgroundImage).toContain("repeating-linear-gradient(45deg");
    expect(node.style.backgroundImage).toContain("hsl(var(--mint) / 0.22)");
    expect(node.style.backgroundImage).toContain("8px");
  });
});

describe("HeroCard", () => {
  it("shows label, value and hint", () => {
    render(<HeroCard label="Gross profit" value="+$1,204" hint="18 winning trades" />);
    expect(screen.getByText("Gross profit")).toBeInTheDocument();
    expect(screen.getByText("+$1,204")).toBeInTheDocument();
    expect(screen.getByText("18 winning trades")).toBeInTheDocument();
  });

  it("carries the ring watermark in both tones", () => {
    const { container } = render(<HeroCard tone="mint" value="1" />);
    expect(container.querySelector("[aria-hidden]")).toBeInTheDocument();
    const { container: ink } = render(<HeroCard tone="ink" value="1" />);
    expect(ink.querySelector("[aria-hidden]")).toBeInTheDocument();
  });

  it("renders an accessory without nesting it in the text block", () => {
    render(<HeroCard value="1" accessory={<span data-testid="bridge">→</span>} />);
    expect(screen.getByTestId("bridge")).toBeInTheDocument();
  });
});

describe("GhostBarChart", () => {
  const data = [
    { label: "Jun", value: 400 },
    { label: "Jul", value: -200 },
    { label: "Aug", value: 600 },
  ];

  it("describes every period to assistive tech", () => {
    render(<GhostBarChart data={data} formatValue={(v) => `$${v}`} />);
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Net P&L by month: Jun $400, Jul $-200, Aug $600",
    );
  });

  it("fills only the newest period", () => {
    const { container } = render(<GhostBarChart data={data} />);
    const bars = container.querySelectorAll(".relative.flex-1 > div");
    expect(bars[0].className).toContain("border-foreground/25");
    expect(bars[2].className).toContain("bg-ink-surface");
  });

  it("marks the newest period even when it has nothing closed", () => {
    const { container } = render(
      <GhostBarChart data={[{ label: "Nov", value: 100 }, { label: "Dec", value: 0 }]} />,
    );
    const bars = container.querySelectorAll(".relative.flex-1 > div");
    expect(bars[1].className).toContain("bg-ink-surface");
    expect(bars[1].querySelector(".bg-mint")).toBeNull();
  });

  it("puts the zero line between gains and losses", () => {
    const { container } = render(<GhostBarChart data={data} />);
    const rule = container.querySelector(".absolute.inset-x-0") as HTMLElement;
    // gains 600, losses 200 -> 75% of the plot sits above the line
    expect(rule.style.top).toBe("75%");
  });

  it("drops the line when nothing is negative", () => {
    const { container } = render(
      <GhostBarChart data={[{ label: "Jun", value: 1 }, { label: "Jul", value: 2 }]} />,
    );
    const rule = container.querySelector(".absolute.inset-x-0") as HTMLElement;
    expect(rule.style.top).toBe("100%");
  });
});

describe("AreaTrend", () => {
  const data = [
    { label: "Mon", value: 10 },
    { label: "Tue", value: 30 },
    { label: "Wed", value: 20 },
  ];

  it("renders a line and gradient area for the series", () => {
    render(<AreaTrend data={data} formatValue={(v) => `$${v}`} />);
    const chart = screen.getByRole("img");
    expect(chart).toHaveAccessibleName("Cumulative P&L: Mon $10, Tue $30, Wed $20");
    expect(chart.querySelectorAll("path")).toHaveLength(2);
  });

  it("shows the focus dot and rule for the nearest point", () => {
    const { container } = render(<AreaTrend data={data} />);
    const host = container.firstElementChild as HTMLElement;
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 200, height: 180, right: 200, bottom: 180, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    fireEvent.pointerMove(host, { clientX: 190 });
    expect(container.querySelectorAll("span")).toHaveLength(3);
    expect(screen.getByText("20")).toBeInTheDocument();

    fireEvent.pointerMove(host, { clientX: 100 });
    expect(screen.getByText("30")).toBeInTheDocument();
  });

  it("renders nothing for an empty series", () => {
    const { container } = render(<AreaTrend data={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
