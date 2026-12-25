import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cn, focusRing } from "../cn";

/* Tabs in two shapes, with what is chosen in ink and never in the accent:
   - "segmented" (default): the shell's segmented control (.ox-seg), to change view.
   - "line": the shell's underlined row (.ox-tabs), for the sections of a page. */
type Variant = "segmented" | "line";
const VariantContext = React.createContext<Variant>("segmented");

export function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("grid gap-4", className)} {...props} />;
}

export function TabsList({ className, variant = "segmented", ...props }: React.ComponentProps<typeof TabsPrimitive.List> & { variant?: Variant }) {
  return (
    <VariantContext.Provider value={variant}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(
          variant === "line"
            ? "flex w-full max-w-full gap-0.5 overflow-x-auto border-b border-line"
            : "inline-flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-md border border-line bg-surface-2 p-0.5",
          className,
        )}
        {...props}
      />
    </VariantContext.Provider>
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const variant = React.useContext(VariantContext);
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex flex-none cursor-pointer items-center gap-1.5 text-m leading-none font-medium whitespace-nowrap text-fg-3 hover:text-fg disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        variant === "line"
          ? "-mb-px h-9 border-b-2 border-transparent px-3 data-[state=active]:border-fg data-[state=active]:font-semibold data-[state=active]:text-fg"
          : "h-[calc(var(--ox-h)-6px)] rounded-sm px-2.5 data-[state=active]:bg-seg-on data-[state=active]:text-fg data-[state=active]:shadow-seg",
        focusRing,
        // Inside a row that scrolls, the ring goes inwards so that it is not cut.
        variant === "line" && "focus-visible:-outline-offset-2 focus-visible:shadow-none",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn("outline-none", focusRing, className)} {...props} />;
}
