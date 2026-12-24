import * as React from "react";
import { cn, focusRing } from "../cn";

export const fieldClass =
  "h-control w-full min-w-0 rounded-md border border-line-strong bg-surface px-3 text-b text-fg shadow-1 placeholder:text-fg-3 hover:border-fg-3 disabled:cursor-default disabled:opacity-55 aria-invalid:border-bad";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return <input data-slot="input" type={type} className={cn(fieldClass, focusRing, className)} {...props} />;
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label data-slot="label" className={cn("grid gap-1.5 text-s font-medium text-fg-2", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(fieldClass, "h-auto min-h-20 py-2 leading-snug", focusRing, className)} {...props} />;
}
