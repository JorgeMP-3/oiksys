import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "../cn";
import es from "../es";

/* KPI: label, figure, change with sign and colour, and its period (like the shell's .ox-kpi and .ox-delta). The colour
   says whether the change is good, not whether it goes up: for CPL, going down is good (`better="down"`). The figure is
   tabular, so that it does not jump when the client or the period changes. */

export type DeltaTone = "good" | "bad" | "neutral";

const nf = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * What the change is in: "%" against the previous value (leads, spend) or "pp", points, when the figure is already a
 * percentage (CTR, conversion): from 2.16 % to 1.86 % is −0.3 pp, not −0.3 %.
 */
export type DeltaUnit = "%" | "pp";

/** «+12,4 %», «−3,0 %», «0,0 %» or «−0,3 p. p.», with a real minus sign (U+2212) so that the figure does not move. */
export function formatDelta(value: number, unit: DeltaUnit = "%"): string {
  const n = Math.abs(value) < 0.05 ? 0 : value;
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${nf.format(Math.abs(n))} ${unit === "pp" ? es.percentagePoints : "%"}`;
}

/** Which way is good for a figure; "none" if it is neither good nor bad (spend, impressions). */
export type Better = "up" | "down" | "none";

/** The tone of a change: good if it goes the right way; neutral if it is almost zero or the figure has no good
   direction. */
export function deltaTone(percent: number, better: Better = "up"): DeltaTone {
  if (better === "none" || Math.abs(percent) < 0.05) return "neutral";
  return (percent > 0) === (better === "up") ? "good" : "bad";
}

const tones: Record<DeltaTone, string> = {
  good: "bg-good-soft text-good",
  bad: "bg-bad-soft text-bad",
  neutral: "bg-surface-2 text-fg-2",
};

/**
 * The change pill. `percent` is the change (12.4 = +12.4 %; with `unit="pp"`, +12.4 pp); or `children` with the text
 * already made, and `tone`.
 */
export function Delta({
  percent,
  better = "up",
  unit = "%",
  tone,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { percent?: number; better?: Better; unit?: DeltaUnit; tone?: DeltaTone }) {
  const t = tone ?? (percent === undefined ? "neutral" : deltaTone(percent, better));
  const dir = percent === undefined ? 0 : Math.abs(percent) < 0.05 ? 0 : Math.sign(percent);
  const Icon = dir > 0 ? ArrowUpRight : dir < 0 ? ArrowDownRight : Minus;
  return (
    <span
      data-slot="delta"
      data-tone={t}
      className={cn("inline-flex h-5 w-fit items-center gap-0.5 rounded-full pr-1.5 pl-1 text-s leading-none font-semibold whitespace-nowrap tabular-nums", tones[t], className)}
      {...props}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />
      {children ?? (percent === undefined ? "—" : formatDelta(percent, unit))}
    </span>
  );
}

export type StatProps = Omit<React.ComponentProps<"div">, "children"> & {
  label: React.ReactNode;
  value: React.ReactNode;
  /** The unit, at half height and muted («€», «%»). */
  unit?: React.ReactNode;
  /** Change against the previous period (12.4 = +12.4 %). */
  delta?: number;
  /** "pp" if the figure is already a percentage (CTR): the change is in points. */
  deltaUnit?: DeltaUnit;
  better?: Better;
  /** What it is compared with: «frente a los 30 días anteriores». */
  period?: React.ReactNode;
  /**
   * The screen's highlighted figure (only one): with a thin yellow line below in light; yellow, without a line, in
   * dark. The same as the shell's .ox-hero-n.
   */
  emphasis?: boolean;
  /** A skeleton of the same height while it loads (CLS 0). */
  loading?: boolean;
  /** So that a screen reader hears the whole figure if `value` has its own markup. */
  valueLabel?: string;
};

export function Stat({ label, value, unit, delta, deltaUnit = "%", better = "up", period, emphasis = false, loading = false, valueLabel, className, ...props }: StatProps) {
  return (
    <div data-slot="stat" className={cn("grid min-w-0 content-start gap-1.5", className)} {...props}>
      <p className="truncate text-s font-medium text-fg-3">{label}</p>
      {loading ? (
        <span aria-hidden className={cn("block w-28 rounded-xs bg-surface-3", emphasis ? "h-10" : "h-7")} />
      ) : (
        <p
          aria-label={valueLabel}
          data-slot="stat-value"
          className={cn(
            "flex items-baseline gap-0.5 truncate font-semibold tabular-nums",
            emphasis
              ? "w-fit max-w-full bg-[linear-gradient(var(--ox-hero-bar),var(--ox-hero-bar))] bg-[length:100%_3px] bg-bottom bg-no-repeat pb-2 text-hero leading-none tracking-[-0.035em] text-hero-num"
              : "text-kpi leading-[1.05] tracking-[-0.025em] text-fg",
          )}
        >
          {value}
          {unit && <span className="ml-0.5 text-[0.5em] font-medium tracking-normal text-fg-3">{unit}</span>}
        </p>
      )}
      {(delta !== undefined || period) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {delta !== undefined && !loading && <Delta percent={delta} unit={deltaUnit} better={better} />}
          {period && <span className="min-w-0 text-s text-pretty text-fg-3">{period}</span>}
        </div>
      )}
    </div>
  );
}

/**
 * Several KPIs in a card, separated by thin lines (like the shell's .ox-stats). They share the space by themselves: 2
 * on a phone and up to `columns` on a desktop.
 */
export function StatGroup({ className, columns = 4, ...props }: React.ComponentProps<"div"> & { columns?: 2 | 3 | 4 | 5 | 6 }) {
  const cols = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" }[columns];
  return (
    <div
      data-slot="stat-group"
      className={cn(
        "grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface shadow-1",
        cols,
        "[&>*]:px-5 [&>*]:py-4 [&>*]:shadow-[-1px_0_0_var(--ox-line),0_-1px_0_var(--ox-line)]",
        className,
      )}
      {...props}
    />
  );
}
