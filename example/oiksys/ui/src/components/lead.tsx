import type { ComponentProps } from "react";
import { cn } from "../cn";

/** The work that leads the page. The page chooses the layout and spacing. */
export function Lead({ as: Tag = "section", className, ...props }: ComponentProps<"section"> & { as?: "section" | "article" }) {
  return <Tag data-slot="lead" className={cn("bg-accent text-accent-ink dark:bg-surface dark:text-fg dark:border-l-4 dark:border-hero-bar", className)} {...props} />;
}
