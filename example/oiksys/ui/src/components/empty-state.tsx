import * as React from "react";
import { cn } from "../cn";

/* Empty: it says what happens, why and what to do (like the shell's .ox-empty). Never a loose sentence in a large box.
   - `variant="dashed"` (default): a gap to fill in, with a dashed border.
   - `variant="plain"`: inside a card that already has its border.
   - `tone="error"`: something failed; it comes with the way out («Reintentar»). */
export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = "dashed",
  tone = "empty",
  size = "md",
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  variant?: "dashed" | "plain";
  tone?: "empty" | "error";
  size?: "sm" | "md";
}) {
  const error = tone === "error";
  return (
    <div
      data-slot="empty-state"
      role={error ? "alert" : undefined}
      className={cn(
        "grid min-w-0 justify-items-center gap-1 rounded-lg text-center",
        size === "sm" ? "px-4 py-6" : "px-6 py-10",
        variant === "dashed" && "border border-dashed border-line-strong",
        error && "border-solid border-[color-mix(in_srgb,var(--ox-bad)_35%,transparent)] bg-bad-soft",
        className,
      )}
      {...props}
    >
      {icon && (
        <div
          aria-hidden
          className={cn(
            "mb-2 grid place-items-center rounded-full [&_svg]:size-4",
            size === "sm" ? "size-8" : "size-10",
            error ? "bg-surface text-bad" : "bg-surface-2 text-fg-3 ring-1 ring-line",
          )}
        >
          {icon}
        </div>
      )}
      <p className="text-b font-medium text-fg">{title}</p>
      {description && <p className={cn("max-w-md text-m text-pretty", error ? "text-fg-2" : "text-fg-3")}>{description}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
