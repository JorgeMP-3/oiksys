import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { cn, focusRing } from "../cn";

/* A base for TanStack Table: only markup and styles (like the shell's .ox-table). The module's table keeps the state
   (order, filters, pages); here, aria-sort in the header and a chosen row with data-state="selected".
   - Fixed header: it sticks to the top when scrolling inside the table. With `maxHeight` the table scrolls by itself
     and the header stays in sight; without it, the table grows with its rows.
   - Compact rows: 40 px (32 with `dense`). Figures on the right and tabular with `numeric`.
   - Borders by cell (border-separate): a stuck header does not lose its line when scrolling. */
export function Table({
  className,
  dense = false,
  maxHeight,
  containerClassName,
  ...props
}: React.ComponentProps<"table"> & { dense?: boolean; maxHeight?: number | string; containerClassName?: string }) {
  const style = maxHeight === undefined ? undefined : { maxHeight: typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight };
  return (
    <div
      data-slot="table-container"
      className={cn("relative w-full overflow-auto rounded-lg border border-line bg-surface shadow-1", containerClassName)}
      style={style}
    >
      <table
        data-slot="table"
        data-dense={dense || undefined}
        className={cn("group/table w-full caption-bottom border-separate border-spacing-0 text-m text-fg tabular-nums", className)}
        {...props}
      />
    </div>
  );
}

export function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return <thead data-slot="table-header" className={cn("[&_th]:sticky [&_th]:top-0 [&_th]:z-10", className)} {...props} />;
}

export function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" className={cn("[&>tr:last-child>*]:border-b-0", className)} {...props} />;
}

export function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("bg-surface-2 font-semibold [&_td]:border-t [&_td]:border-b-0 [&_td]:border-line-strong [&_th]:border-t [&_th]:border-b-0 [&_th]:border-line-strong", className)}
      {...props}
    />
  );
}

export function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn("[&>td]:border-b [&>td]:border-line [&>th]:border-b [&>th]:border-line hover:bg-surface-2 data-[state=selected]:bg-surface-3", className)}
      {...props}
    />
  );
}

export type TableSort = "ascending" | "descending" | "none";

/**
 * A header cell. `numeric` aligns it to the right. With `onSort` it is a sort button and `sort` says the current order
 * (aria-sort); the icon repeats it for those who see.
 */
export function TableHead({
  className,
  numeric = false,
  sort,
  onSort,
  children,
  ...props
}: React.ComponentProps<"th"> & { numeric?: boolean; sort?: TableSort; onSort?: () => void }) {
  const Icono = sort === "ascending" ? ArrowUp : sort === "descending" ? ArrowDown : ChevronsUpDown;
  return (
    <th
      data-slot="table-head"
      aria-sort={onSort || sort ? (sort ?? "none") : undefined}
      className={cn(
        "h-row-head border-b border-line bg-surface-2 px-3 text-left align-middle text-s font-medium whitespace-nowrap text-fg-3 first:pl-4 last:pr-4",
        "aria-[sort=ascending]:text-fg aria-[sort=descending]:text-fg",
        numeric && "text-right",
        className,
      )}
      {...props}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn("-mx-1 inline-flex cursor-pointer items-center gap-1 rounded-xs px-1 py-0.5 hover:text-fg", numeric && "flex-row-reverse", focusRing)}
        >
          {children}
          <Icono aria-hidden className={cn("size-3.5 shrink-0", sort === "none" || !sort ? "opacity-50" : "")} />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function TableCell({ className, numeric = false, ...props }: React.ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      data-slot="table-cell"
      className={cn("h-row px-3 align-middle whitespace-nowrap first:pl-4 last:pr-4 group-data-[dense]/table:h-row-dense", numeric && "text-right", className)}
      {...props}
    />
  );
}

export function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return <caption data-slot="table-caption" className={cn("py-3 text-s text-fg-3", className)} {...props} />;
}

/** The empty state inside the table: a row that takes every column, with the cause and the way out. */
export function TableEmpty({
  colSpan,
  title,
  description,
  action,
  icon,
  className,
}: {
  colSpan: number;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <tr data-slot="table-empty" className="hover:bg-transparent">
      <td colSpan={colSpan} className={cn("px-4 py-10 text-center", className)}>
        <div className="mx-auto grid max-w-sm justify-items-center gap-1">
          {icon && <div className="mb-2 grid size-9 place-items-center rounded-full bg-surface-2 text-fg-3 [&_svg]:size-4">{icon}</div>}
          <p className="text-b font-medium text-fg">{title}</p>
          {description && <p className="text-m whitespace-normal text-fg-3">{description}</p>}
          {action && <div className="mt-3">{action}</div>}
        </div>
      </td>
    </tr>
  );
}
