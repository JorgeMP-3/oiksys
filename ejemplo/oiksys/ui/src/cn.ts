import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/* tailwind-merge has to know our own scale (tokens.css): without this, `text-m` looks like a colour and `cn("text-m",
   "text-fg")` would keep only the colour. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["xs", "s", "m", "b", "card", "lead", "h1", "kpi", "hero", "display", "title", "subtitle", "body", "small", "caps"],
      shadow: ["1", "2", "pop", "seg"],
      spacing: ["control", "control-sm", "control-lg", "row", "row-dense", "row-head", "card", "grid", "section", "page"],
    },
  },
});

/** Join classes and resolve Tailwind conflicts: the last one wins (shadcn pattern). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** The system's visible focus (the same as .ox-btn in shell.css): an ink outline and a yellow halo. */
export const focusRing =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:shadow-[0_0_0_5px_var(--ox-focus-halo)]";
