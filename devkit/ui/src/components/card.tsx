import * as React from "react";
import { cn } from "../cn";

/* Card: the block of everything. The line draws it and the shadow barely separates it from the background (like the
   shell's .ox-card). padding="none" for what goes edge to edge (a table, a chart): its children set their own margin. */
const paddings = { md: "p-card gap-4", sm: "p-4 gap-3", none: "gap-0" } as const;

export function Card({ className, padding = "md", ...props }: React.ComponentProps<"section"> & { padding?: keyof typeof paddings }) {
  return (
    <section
      data-slot="card"
      className={cn("grid min-w-0 content-start rounded-lg border border-line bg-surface text-fg shadow-1", paddings[padding], className)}
      {...props}
    />
  );
}

/* Header: title and description on the left; with CardAction, the action at the top right (shadcn pattern). */
export function CardHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="card-header"
      className={cn("grid auto-rows-min items-start gap-1 sm:has-data-[slot=card-action]:grid-cols-[1fr_auto]", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return <h3 data-slot="card-title" className={cn("flex min-w-0 items-center gap-2 text-subtitle text-fg", className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-m leading-snug text-fg-3", className)} {...props} />;
}

/** What goes to the right of the title (legend, menu, link). On a phone it drops below the description. */
export function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("flex flex-wrap items-center gap-2 max-sm:mt-1 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:self-start sm:justify-self-end", className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("min-w-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.ComponentProps<"footer">) {
  return <footer data-slot="card-footer" className={cn("flex flex-wrap items-center gap-2", className)} {...props} />;
}
