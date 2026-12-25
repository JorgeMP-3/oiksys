import * as React from "react";
import { cn } from "../cn";

/* States with the system's semantic colours; the accent is not a state. A pill; with `dot`, a dot in front (the colour
   never goes alone: always with its text). */
const tones = {
  neutral: "border-line bg-surface-2 text-fg-2",
  good: "border-transparent bg-good-soft text-good",
  warn: "border-transparent bg-warn-soft text-warn",
  bad: "border-transparent bg-bad-soft text-bad",
  learn: "border-transparent bg-learn-soft text-learn",
  solid: "border-transparent bg-fg text-bg",
  accent: "border-transparent bg-accent-soft text-fg",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({ className, tone = "neutral", dot = false, children, ...props }: React.ComponentProps<"span"> & { tone?: BadgeTone; dot?: boolean }) {
  return (
    <span
      data-slot="badge"
      className={cn("inline-flex h-5 w-fit items-center gap-1.5 rounded-full border px-2 text-xs leading-none font-medium whitespace-nowrap tabular-nums [&_svg]:size-3", tones[tone], className)}
      {...props}
    >
      {dot && <span aria-hidden data-slot="badge-dot" className="size-1.5 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}
