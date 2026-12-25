import * as React from "react";
import { Avatar as AvatarPrimitive } from "radix-ui";
import { cn } from "../cn";

export function Avatar({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Root>) {
  return <AvatarPrimitive.Root data-slot="avatar" className={cn("relative inline-flex size-8 shrink-0 overflow-hidden rounded-pill bg-surface-3", className)} {...props} />;
}

export function AvatarImage({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  return <AvatarPrimitive.Image className={cn("size-full object-cover", className)} {...props} />;
}

/** Initials while the image loads or if it fails. */
export function AvatarFallback({ className, ...props }: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return <AvatarPrimitive.Fallback className={cn("flex size-full items-center justify-center text-xs font-medium text-fg-2 uppercase", className)} {...props} />;
}
