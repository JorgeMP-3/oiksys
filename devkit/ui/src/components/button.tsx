import * as React from "react";
import { Slot } from "radix-ui";
import { cn, focusRing } from "../cn";

/* The accent (primary) only for the screen's main action (the shell's contract, visual system). */
const variants = {
  primary: "bg-accent text-accent-ink shadow-[inset_0_-1px_0_rgb(0_0_0/0.12)] hover:bg-accent-hover active:bg-accent-press",
  secondary: "border-line-strong bg-surface text-fg shadow-1 hover:border-fg-3 hover:bg-surface-2",
  ghost: "bg-transparent text-fg-2 hover:bg-surface-2 hover:text-fg",
  danger: "border-line-strong bg-surface text-bad shadow-1 hover:border-bad hover:bg-bad-soft",
} as const;

const sizes = {
  md: "h-control px-3 rounded-md text-m",
  sm: "h-control-sm px-2.5 rounded-sm text-s",
  icon: "size-control p-0 rounded-md",
  "icon-sm": "size-control-sm p-0 rounded-sm",
} as const;

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

export function buttonClass({ variant = "secondary", size = "md", className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "inline-flex cursor-pointer items-center justify-center gap-1.5 border border-transparent font-medium leading-none whitespace-nowrap no-underline transition-colors",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
    focusRing,
    variants[variant],
    sizes[size],
    className,
  );
}

export type ButtonProps = React.ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Paints the child (a link, a router Link) with the look of the button. */
  asChild?: boolean;
};

export function Button({ variant, size, asChild = false, className, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" type={asChild ? type : (type ?? "button")} className={buttonClass({ variant, size, className })} {...props} />;
}
