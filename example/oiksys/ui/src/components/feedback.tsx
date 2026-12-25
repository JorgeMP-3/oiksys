import * as React from "react";
import { LoaderCircle } from "lucide-react";
import { cn } from "../cn";
import es from "../es";

/* Spinner: the only thing that moves (otherwise it does not say that something is loading); still with
   prefers-reduced-motion. Skeleton: still, without a shine. */
export function Spinner({ className, label = es.loading, ...props }: React.ComponentProps<"svg"> & { label?: string }) {
  return <LoaderCircle role="status" aria-label={label} data-slot="spinner" className={cn("size-4 animate-spin text-fg-3 motion-reduce:animate-none", className)} {...props} />;
}

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="skeleton" aria-hidden className={cn("rounded-sm bg-surface-3", className)} {...props} />;
}
