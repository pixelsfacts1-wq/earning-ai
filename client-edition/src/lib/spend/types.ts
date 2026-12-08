/** Serializable view models passed from the Spend server pages to their components. */
import type { AvatarTone } from "@/components/app/avatar";

export type StatTileData = {
  label: string;
  value: string;
  meta: string;
  /** Budget meter (exact percent); warn = warning colour (≥ first alert threshold). */
  meter?: { pct: number; warn: boolean } | null;
  /** Placeholder value ("Not set", "—", "$0.00") in text/tertiary. */
  muted?: boolean;
  metaTone?: "warning";
  href?: string;
};

export type ChartSeries = { key: string; label: string; color: string; total: number };

export type ChartData = {
  /** ISO day per slot. */
  days: string[];
  series: ChartSeries[];
  /** [day][series] USD */
  values: number[][];
  todayIndex: number;
  /** Budget pace per day (USD), or null. */
  pace: number | null;
  /** "Rest of Oct — no spend yet" (shaded future days), or null. */
  restLabel: string | null;
  /** "API" | "app" (screen-reader summary) */
  stackedBy: string;
};

export type Badge = "Reported" | "Estimated";

export type BreakdownRowData = {
  key: string;
  href?: string;
  /** Series colour (CSS colour or var()). Omit for rows without a swatch. */
  swatch?: string;
  avatar?: { initials: string; tone: AvatarTone };
  name: string;
  sub: string;
  spend: string;
  sharePct: number;
  shareColor: string;
  col3: string;
  col4: string;
  col5: string;
  badge?: Badge | null;
  selected?: boolean;
};

export type BreakdownColumns = [string, string, string, string, string, string, string];

export type CallRowData = {
  id: string;
  time: string;
  timeTitle: string;
  col2: string;
  model: string;
  units: string;
  cost: string;
  ok: boolean;
  errorLabel?: string;
};

export type SplitItem = { key: string; name: string; value: string; pct: number; color: string; caption: string; href?: string };

export type AlertData = { title: string; body: string; href?: string };

export type RangeData = {
  kind: "month" | "30d" | "custom";
  label: string;
  chipLabel: string;
  fromIso: string;
  toIso: string;
  maxIso: string;
  query: string;
};
