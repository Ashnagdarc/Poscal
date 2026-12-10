export type ImpactTone = "high" | "medium" | "low" | "holiday";
export type DayKind = "past" | "today" | "future";

const CURRENCY_LABELS: Record<string, string> = {
  USD: "US dollar",
  EUR: "Euro",
  GBP: "British pound",
  JPY: "Japanese yen",
  AUD: "Australian dollar",
  NZD: "New Zealand dollar",
  CAD: "Canadian dollar",
  CHF: "Swiss franc",
  CNY: "Chinese yuan",
};

const SUFFIX: Record<string, number> = {
  k: 1_000,
  m: 1_000_000,
  b: 1_000_000_000,
};

export function impactTone(impact: string): ImpactTone {
  switch (impact.toLowerCase()) {
    case "high":
      return "high";
    case "medium":
      return "medium";
    case "holiday":
      return "holiday";
    case "low":
    default:
      return "low";
  }
}

export function toneLabel(tone: ImpactTone): string {
  switch (tone) {
    case "high":
      return "High";
    case "medium":
      return "Medium";
    case "low":
      return "Low";
    case "holiday":
      return "Holiday";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
}

export function impactSummary(tone: ImpactTone): string {
  switch (tone) {
    case "high":
      return "High impact. A surprise here often moves the currency.";
    case "medium":
      return "Medium impact. Price can react if the print misses the forecast.";
    case "low":
      return "Low impact. Usually a smaller move, unless it surprises.";
    case "holiday":
      return "Holiday or clock change. No figure, and liquidity can be thin.";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
}

export function currencyLabel(country: string): string {
  const code = country.trim().toUpperCase();
  return CURRENCY_LABELS[code] ?? code;
}

export function dayKind(dayMs: number, nowMs: number): DayKind {
  const day = startOfLocalDay(dayMs);
  const today = startOfLocalDay(nowMs);
  if (day < today) return "past";
  if (day > today) return "future";
  return "today";
}

export function shortRelative(scheduledAtMs: number, nowMs: number): string {
  const delta = scheduledAtMs - nowMs;
  const minutes = Math.round(Math.abs(delta) / 60_000);
  if (minutes < 1) return delta >= 0 ? "Now" : "Just now";
  if (minutes < 60) return delta >= 0 ? `In ${minutes}m` : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const body = remainder === 0 ? `${hours}h` : `${hours}h ${remainder}m`;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return delta >= 0 ? `In ${days}d` : `${days}d ago`;
  }
  return delta >= 0 ? `In ${body}` : `${body} ago`;
}

/** The size of a gap with no direction baked in, so the caller can label it correctly. */
export function relativeAmount(deltaMs: number): string {
  const minutes = Math.round(Math.abs(deltaMs) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const remainder = minutes % 60;
    return remainder === 0 ? `${hours}h` : `${hours}h ${remainder}m`;
  }
  return `${Math.floor(hours / 24)}d`;
}

export function formatFigure(value: string | null, unit: string | null): string {
  if (!value) return "—";
  return unit ? `${value}${unit}` : value;
}

export type HeroHeadline = { value: string; label: string };

/**
 * One number carries the card: the wait while a release is pending, the print once
 * it is out. `clock` is the local release time already formatted by the caller.
 */
export function heroHeadline(
  event: { scheduledAtMs: number; actual: string | null },
  nowMs: number,
  clock: string,
): HeroHeadline {
  if (event.scheduledAtMs > nowMs) {
    const amount = relativeAmount(event.scheduledAtMs - nowMs);
    return amount === "now"
      ? { value: "now", label: "printing" }
      : { value: amount, label: `until ${clock}` };
  }
  if (!event.actual) return { value: "—", label: `no figure · ${clock}` };
  return { value: event.actual, label: `printed ${clock}` };
}

/** The hero already shows the actual, so only the reference figures are left to say. */
export function heroFigures(event: {
  estimate: string | null;
  previous: string | null;
  unit: string | null;
}): { label: string; value: string }[] {
  return [
    { label: "Forecast", value: formatFigure(event.estimate, event.unit) },
    { label: "Previous", value: formatFigure(event.previous, event.unit) },
  ].filter((figure) => figure.value !== "—");
}

export function parseCalendarNumber(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/,/g, "").replace(/%/g, "");
  const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)([kmb])?$/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const suffix = match[2]?.toLowerCase();
  return suffix ? value * SUFFIX[suffix] : value;
}

export function releaseVerdict(actual: string | null, estimate: string | null): string | null {
  if (!actual || !estimate) return null;
  if (actual.includes("%") !== estimate.includes("%")) return null;
  const printed = parseCalendarNumber(actual);
  const forecast = parseCalendarNumber(estimate);
  if (printed === null || forecast === null) return null;
  const epsilon = Math.max(Math.abs(forecast) * 0.0001, 1e-9);
  if (Math.abs(printed - forecast) <= epsilon) return "In line with forecast";
  return printed > forecast ? "Above forecast" : "Below forecast";
}

export function formatZoneClock(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(ms);
}

const TONE_RANK: Record<ImpactTone, number> = { high: 3, medium: 2, low: 1, holiday: 0 };

export type ReleaseBlock<T> = {
  key: string;
  atMs: number;
  tone: ImpactTone;
  events: T[];
};

/**
 * Releases that print together are one decision moment, so they are read as one
 * block: the 20:00 rate, its projections and the 20:30 presser are not three rows.
 */
export function timeBlocks<T extends { scheduledAtMs: number; impact: string }>(
  events: readonly T[],
): ReleaseBlock<T>[] {
  const sorted = [...events].sort((a, b) => a.scheduledAtMs - b.scheduledAtMs);
  const blocks: ReleaseBlock<T>[] = [];

  for (const event of sorted) {
    const atMs = startOfLocalMinute(event.scheduledAtMs);
    const tone = impactTone(event.impact);
    const last = blocks[blocks.length - 1];

    if (last && last.atMs === atMs) {
      last.events.push(event);
      if (TONE_RANK[tone] > TONE_RANK[last.tone]) last.tone = tone;
      continue;
    }

    blocks.push({ key: String(atMs), atMs, tone, events: [event] });
  }

  return blocks;
}

/**
 * The one release worth a countdown: the next one that can move the currency in
 * view. Once the day is spent, the newest print that actually has a figure takes
 * the slot, because that number is why a trader comes back.
 */
export function nextUpEvent<T extends { scheduledAtMs: number; country: string; actual?: string | null }>(
  events: readonly T[],
  nowMs: number,
  currency: string | null,
): T | null {
  const wanted = currency?.trim().toUpperCase() ?? null;
  const pool = wanted
    ? events.filter((event) => event.country.trim().toUpperCase() === wanted)
    : [...events];

  const upcoming = pool
    .filter((event) => event.scheduledAtMs > nowMs)
    .sort((a, b) => a.scheduledAtMs - b.scheduledAtMs);
  if (upcoming.length > 0) return upcoming[0];

  const released = pool
    .filter((event) => event.scheduledAtMs <= nowMs)
    .sort((a, b) => b.scheduledAtMs - a.scheduledAtMs);

  return released.find((event) => event.actual) ?? released[0] ?? null;
}

export type CurrencySummary = {
  country: string;
  label: string;
  count: number;
  highCount: number;
};

export function visibleCurrencies<T extends { country: string; impact: string }>(
  events: readonly T[],
): CurrencySummary[] {
  const rows = new Map<string, CurrencySummary>();

  for (const event of events) {
    const country = event.country.trim().toUpperCase();
    if (!country) continue;
    const row = rows.get(country) ?? { country, label: currencyLabel(country), count: 0, highCount: 0 };
    row.count += 1;
    if (impactTone(event.impact) === "high") row.highCount += 1;
    rows.set(country, row);
  }

  return [...rows.values()].sort(
    (a, b) => b.highCount - a.highCount || b.count - a.count || a.country.localeCompare(b.country),
  );
}

/** Only preselect a currency when something in it is actually scheduled that day. */
export function defaultCurrencyFilter(
  summary: readonly { country: string }[],
  accountCurrency: string | null,
): string | null {
  const wanted = accountCurrency?.trim().toUpperCase();
  if (!wanted) return null;
  return summary.some((row) => row.country === wanted) ? wanted : null;
}

export function isForexFactoryDetailUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "www.forexfactory.com";
  } catch {
    return false;
  }
}

function startOfLocalDay(ms: number): number {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function startOfLocalMinute(ms: number): number {
  const date = new Date(ms);
  date.setSeconds(0, 0);
  return date.getTime();
}
