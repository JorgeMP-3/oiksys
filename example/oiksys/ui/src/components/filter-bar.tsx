import * as React from "react";
import { Select as SelectPrimitive, ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn, focusRing } from "../cn";
import es from "../es";

/* The wall's filter bar: client, period, account and search, all at the same height (h-control) and with the same box
   as the shell's .ox-sel: the muted label inside and the value in ink. From md it sticks to the top when scrolling, so
   that a long wall can be narrowed without going back to the start; not on a phone, where it would take half the
   screen. What goes on the right (view, order), in FilterBarEnd. */
export function FilterBar({ className, sticky = true, label = es.filters, ...props }: React.ComponentProps<"div"> & { sticky?: boolean; label?: string }) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="filter-bar"
      className={cn("flex flex-wrap items-center gap-2 py-3", sticky && "bg-bg md:sticky md:top-0 md:z-20", className)}
      {...props}
    />
  );
}

export function FilterBarEnd({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="filter-bar-end" className={cn("ml-auto flex flex-wrap items-center gap-2", className)} {...props} />;
}

const box =
  "inline-flex h-control max-w-full min-w-0 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2.5 text-m text-fg shadow-1 hover:border-fg-3";

export type FilterOption = { value: string; label: string; hint?: string };

/** A dropdown with the label inside: «Cliente  Grupo Ejemplo ⌄». Radix Select: keyboard, screen reader and no <style>. */
export function FilterSelect({
  label,
  options,
  value,
  onValueChange,
  placeholder = es.all,
  className,
  contentClassName,
  disabled,
}: {
  label: string;
  options: FilterOption[];
  value?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  contentClassName?: string;
  disabled?: boolean;
}) {
  const id = React.useId();
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        aria-labelledby={`${id}-l`}
        data-slot="filter-select"
        className={cn(box, focusRing, "cursor-pointer pr-2 disabled:cursor-default disabled:opacity-55 data-[placeholder]:[&>[data-value]]:text-fg-3", className)}
      >
        <span id={`${id}-l`} className="shrink-0 text-s text-fg-3">
          {label}
        </span>
        <span data-value className="min-w-0 truncate font-medium">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown aria-hidden className="ml-0.5 size-3.5 shrink-0 text-fg-3" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          align="start"
          className={cn(
            "relative z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border border-line bg-raised text-fg shadow-pop",
            contentClassName,
          )}
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                className="relative flex h-control-sm w-full cursor-pointer items-center gap-2 rounded-xs pr-8 pl-2 text-m outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2"
              >
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                {o.hint && <span className="ml-auto text-s text-fg-3 tabular-nums">{o.hint}</span>}
                <span className="absolute right-2 flex size-4 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <Check aria-hidden className="size-4" />
                  </SelectPrimitive.ItemIndicator>
                </span>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/** Search, with the same box: magnifier, field and a button to empty it when it has text. */
export function FilterSearch({
  label = es.search,
  value,
  onValueChange,
  placeholder,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  label?: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <label data-slot="filter-search" className={cn(box, "min-w-48 flex-1 cursor-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus focus-within:shadow-[0_0_0_5px_var(--ox-focus-halo)]", className)}>
      <Search aria-hidden className="size-3.5 shrink-0 text-fg-3" />
      <span className="sr-only">{label}</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        className="h-full min-w-0 flex-1 border-0 bg-transparent text-m text-fg outline-none placeholder:text-fg-3 [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
      {value && (
        <button
          type="button"
          aria-label={es.clearSearch}
          onClick={() => onValueChange("")}
          className={cn("-mr-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-xs text-fg-3 hover:bg-surface-2 hover:text-fg", focusRing)}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      )}
    </label>
  );
}

/** Segmented (cards/table, 7/30/90 days): one chosen, in ink. Radix ToggleGroup: arrows to move. */
export function Segmented({
  options,
  value,
  onValueChange,
  label,
  className,
}: {
  options: { value: string; label: React.ReactNode; icon?: React.ReactNode }[];
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onValueChange(v)}
      aria-label={label}
      data-slot="segmented"
      className={cn("inline-flex h-control items-center gap-0.5 rounded-md border border-line bg-surface-2 p-0.5", className)}
    >
      {options.map((o) => (
        <ToggleGroupPrimitive.Item
          key={o.value}
          value={o.value}
          className={cn(
            "inline-flex h-full cursor-pointer items-center gap-1.5 rounded-sm px-2.5 text-m leading-none font-medium whitespace-nowrap text-fg-3 hover:text-fg [&_svg]:size-3.5",
            "data-[state=on]:bg-seg-on data-[state=on]:text-fg data-[state=on]:shadow-seg",
            focusRing,
          )}
        >
          {o.icon}
          {o.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
