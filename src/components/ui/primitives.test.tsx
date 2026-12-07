import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { SectionLabel } from "@/components/ui/section-label";
import { ArrowChip } from "@/components/ui/arrow-chip";
import { PillGroup } from "@/components/ui/pill-group";
import { ValuePill } from "@/components/ui/value-pill";
import { MetricCard } from "@/components/ui/metric-card";

describe("SectionLabel", () => {
  it("renders its text", () => {
    render(<SectionLabel>Recent activity</SectionLabel>);
    expect(screen.getByText("Recent activity")).toBeInTheDocument();
  });
});

describe("ArrowChip", () => {
  it("is decorative unless given a label", () => {
    const { rerender } = render(<ArrowChip />);
    expect(screen.queryByRole("img")).toBeNull();

    rerender(<ArrowChip label="Open journal" />);
    expect(screen.getByRole("img", { name: "Open journal" })).toBeInTheDocument();
  });
});

describe("PillGroup", () => {
  const options = [
    { value: "6mo", label: "6 mo" },
    { value: "1mo", label: "1 mo" },
    { value: "1w", label: "1 w" },
  ];

  it("marks only the selected option as checked", () => {
    render(<PillGroup options={options} value="1mo" onChange={() => {}} ariaLabel="Range" />);
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
  });

  it("reports the clicked option", async () => {
    const onChange = vi.fn();
    render(<PillGroup options={options} value="6mo" onChange={onChange} ariaLabel="Range" />);
    await userEvent.click(screen.getByRole("radio", { name: "1 w" }));
    expect(onChange).toHaveBeenCalledWith("1w");
  });

  it("uses a roving tab stop and wraps with the arrow keys", async () => {
    const onChange = vi.fn();
    render(<PillGroup options={options} value="1w" onChange={onChange} ariaLabel="Range" />);

    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "1 w" })).toHaveFocus();

    await userEvent.keyboard("{ArrowLeft}");
    expect(onChange).toHaveBeenLastCalledWith("1mo");
    expect(screen.getByRole("radio", { name: "1 mo" })).toHaveFocus();

    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith("6mo");
    expect(screen.getByRole("radio", { name: "6 mo" })).toHaveFocus();
  });
});

describe("ValuePill", () => {
  it("renders label and value for both variants", () => {
    render(
      <>
        <ValuePill label="Start" value="$10,000" variant="dashed" />
        <ValuePill label="Now" value="$12,480" variant="ink" />
      </>,
    );
    expect(screen.getByText("Start")).toBeInTheDocument();
    expect(screen.getByText("$12,480")).toBeInTheDocument();
  });

  it("dashes the start variant and fills the current one", () => {
    const { container } = render(<ValuePill label="Start" value="$10,000" />);
    expect(container.firstChild).toHaveClass("border-dashed");
    const { container: ink } = render(
      <ValuePill label="Now" value="$12,480" variant="ink" />,
    );
    expect(ink.firstChild).toHaveClass("bg-ink-surface");
  });
});

describe("MetricCard", () => {
  it("shows label, value and hint", () => {
    render(<MetricCard label="Closed trades" value={24} hint="last 30 days" />);
    expect(screen.getByText("Closed trades")).toBeInTheDocument();
    expect(screen.getByText("24")).toBeInTheDocument();
    expect(screen.getByText("last 30 days")).toBeInTheDocument();
  });

  it("becomes a router link when given a target", () => {
    render(
      <MemoryRouter>
        <MetricCard label="Journal" value={12} to="/journal" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /Journal 12/ })).toHaveAttribute("href", "/journal");
  });

  it("becomes a button when it only has a handler", async () => {
    const onClick = vi.fn();
    render(<MetricCard label="Position size" value="0.12" onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: /Position size/ }));
    expect(onClick).toHaveBeenCalled();
  });

  it("stays static without a target or handler", () => {
    render(<MetricCard label="Net P&L" value="+$412" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
