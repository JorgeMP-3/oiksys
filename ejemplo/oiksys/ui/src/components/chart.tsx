import * as React from "react";
import { cn } from "../cn";

/* Chart theme for Recharts, without depending on recharts: props ready to spread and a tooltip content. Everything is
   the shell's var(--ox-chart-*), so the shell changes light and dark without recompiling (Recharts writes these values
   in stroke/fill, which accept CSS variables).
   
       <CartesianGrid {...chartTheme.grid} />
       <XAxis dataKey="dia" {...chartTheme.xAxis} />
       <YAxis {...chartTheme.yAxis} />
       <Tooltip {...chartTheme.tooltip} content={<ChartTooltipContent valueFormatter={euros} />} />
       <Area dataKey="leads" {...chartTheme.area} />
       <Line dataKey="anterior" {...chartTheme.reference} />
       <Bar dataKey="gasto" {...chartTheme.bar(0)} />
   
   Rules (validated with the palette): one series goes in ink over a yellow area (light) or in yellow (dark); several,
   with seriesColor(0…4) in that order, without skipping or repeating, and with a legend (ChartLegend). More than five:
   group the rest in «Otros» (seriesColor(5) is its grey). A single Y axis. No animations. The text of axes, legends and
   tooltip is in ink or muted, never in the colour of the series. */

const series = ["var(--ox-chart-1)", "var(--ox-chart-2)", "var(--ox-chart-3)", "var(--ox-chart-4)", "var(--ox-chart-5)"] as const;

/** The colour of series i (0…4). From the sixth on, the grey of «Otros»: a colour is never repeated or invented. */
export function seriesColor(i: number): string {
  return series[i] ?? "var(--ox-chart-ref)";
}

const tick = { fill: "var(--ox-chart-axis)", fontSize: 11, fontFamily: "var(--ox-font)" } as const;
const activeDot = { r: 4, stroke: "var(--ox-surface)", strokeWidth: 2 } as const;

export const chartTheme = {
  colors: {
    series,
    line: "var(--ox-chart-line)",
    area: "var(--ox-chart-area)",
    grid: "var(--ox-chart-grid)",
    reference: "var(--ox-chart-ref)",
    axis: "var(--ox-chart-axis)",
    cursor: "var(--ox-chart-cursor)",
  },
  /** <CartesianGrid>: only thin horizontal lines. */
  grid: { stroke: "var(--ox-chart-grid)", vertical: false },
  /** <XAxis>: no line or ticks; the labels, muted and without overlapping. */
  xAxis: { axisLine: false, tickLine: false, tickMargin: 8, minTickGap: 24, tick },
  /** <YAxis>: the same, narrow and on the left. */
  yAxis: { axisLine: false, tickLine: false, tickMargin: 6, width: 48, tick },
  /** <Tooltip>: a thin line as cursor and no animation; the content, ChartTooltipContent. */
  tooltip: {
    cursor: { stroke: "var(--ox-chart-cursor)", strokeWidth: 1 },
    isAnimationActive: false,
    wrapperStyle: { outline: "none" },
  },
  /** A single series as an area: ink (light) or yellow (dark) over soft yellow. */
  area: { type: "monotone", stroke: "var(--ox-chart-line)", strokeWidth: 2, fill: "var(--ox-chart-area)", fillOpacity: 0.18, dot: false, activeDot, isAnimationActive: false },
  /** The previous period or a reference: grey and dashed. */
  reference: { type: "monotone", stroke: "var(--ox-chart-ref)", strokeWidth: 1.5, strokeDasharray: "4 4", dot: false, activeDot: false, isAnimationActive: false },
  /** Series i of several, as a line. */
  line: (i: number) => ({ type: "monotone" as const, stroke: seriesColor(i), strokeWidth: 2, dot: false, activeDot, isAnimationActive: false }),
  /** Series i of several, as a bar: 4 px corners at the top and a contained width. */
  bar: (i: number) => ({ fill: seriesColor(i), radius: [4, 4, 0, 0] as [number, number, number, number], maxBarSize: 28, isAnimationActive: false }),
} as const;

/** What Recharts passes to the `content` of <Tooltip>, without importing its types. */
export type ChartTooltipItem = {
  name?: string | number;
  value?: number | string | ReadonlyArray<number | string>;
  color?: string;
  stroke?: string;
  fill?: string;
  dataKey?: string | number | ((obj: unknown) => unknown);
  payload?: unknown;
};

export function ChartTooltipContent({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
  className,
}: {
  active?: boolean;
  payload?: ReadonlyArray<ChartTooltipItem>;
  label?: React.ReactNode;
  labelFormatter?: (label: React.ReactNode) => React.ReactNode;
  valueFormatter?: (value: ChartTooltipItem["value"], item: ChartTooltipItem) => React.ReactNode;
  className?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div data-slot="chart-tooltip" className={cn("grid min-w-36 gap-1.5 rounded-md border border-line bg-raised px-3 py-2 text-s text-fg shadow-pop", className)}>
      {label !== undefined && label !== "" && <p className="font-medium text-fg-2">{labelFormatter ? labelFormatter(label) : label}</p>}
      <ul className="grid gap-1">
        {payload.map((item, i) => (
          <li key={`${String(item.dataKey ?? item.name)}-${i}`} className="flex items-center gap-2">
            <ChartSwatch color={item.color ?? item.stroke ?? item.fill ?? "var(--ox-chart-line)"} />
            <span className="min-w-0 flex-1 truncate text-fg-2">{item.name}</span>
            <span className="font-semibold tabular-nums">{valueFormatter ? valueFormatter(item.value, item) : String(item.value ?? "—")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The colour sample of a series: a small square, or a line (dashed for the reference). */
export function ChartSwatch({ color, shape = "square", className }: { color: string; shape?: "square" | "line" | "dashed"; className?: string }) {
  if (shape === "square") {
    return (
      <svg aria-hidden viewBox="0 0 8 8" className={cn("size-2 shrink-0", className)}>
        <rect width="8" height="8" rx="2" fill={color} />
      </svg>
    );
  }
  return (
    <svg aria-hidden viewBox="0 0 14 4" className={cn("h-1 w-3.5 shrink-0", className)}>
      <line x1="1" y1="2" x2="13" y2="2" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray={shape === "dashed" ? "3 3" : undefined} />
    </svg>
  );
}

/** Legend: whenever there are two series or more. The text, in muted ink; the colour, only in the sample. */
export function ChartLegend({
  items,
  className,
}: {
  items: { label: React.ReactNode; color: string; shape?: "square" | "line" | "dashed" }[];
  className?: string;
}) {
  return (
    <ul data-slot="chart-legend" className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-s text-fg-2", className)}>
      {items.map((it, i) => (
        <li key={i} className="inline-flex items-center gap-1.5">
          <ChartSwatch color={it.color} shape={it.shape} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
