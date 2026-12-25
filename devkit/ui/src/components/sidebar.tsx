import * as React from "react";
import { Slot } from "radix-ui";
import { cn, focusRing } from "../cn";

/* A module's side bar: the list that goes with the content (clients, accounts, folders), on the left on a desktop and
   at the top, scrolling sideways, on a phone. It is not the shell's bar (that one comes from /_shell/v1/): what is
   chosen here is ink over a surface, never the accent (the accent is what is active in the shell's bar).
   
       <SidebarLayout sidebar={<Sidebar label="Clientes">…</Sidebar>}>content</SidebarLayout> */
export function SidebarLayout({ sidebar, className, children, ...props }: React.ComponentProps<"div"> & { sidebar: React.ReactNode }) {
  return (
    <div data-slot="sidebar-layout" className={cn("grid min-w-0 gap-4 md:grid-cols-[232px_minmax(0,1fr)] md:gap-6", className)} {...props}>
      {sidebar}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Sidebar({ label, className, children, ...props }: React.ComponentProps<"nav"> & { label: string }) {
  return (
    <nav
      aria-label={label}
      data-slot="sidebar"
      className={cn("grid min-w-0 content-start gap-4 md:sticky md:top-4 md:max-h-[calc(100dvh-32px)] md:overflow-y-auto", className)}
      {...props}
    >
      {children}
    </nav>
  );
}

/** A group with its title in small capitals. On a phone, its items line up and scroll. */
export function SidebarSection({ title, className, children, ...props }: Omit<React.ComponentProps<"div">, "title"> & { title?: React.ReactNode }) {
  const id = React.useId();
  return (
    <div data-slot="sidebar-section" className={cn("grid min-w-0 gap-1", className)} {...props}>
      {title && (
        <p id={id} className="px-2 text-caps text-fg-3 uppercase">
          {title}
        </p>
      )}
      <ul
        aria-labelledby={title ? id : undefined}
        className="-mx-1 flex min-w-0 gap-0.5 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:overflow-visible md:px-0 md:pb-0"
      >
        {children}
      </ul>
    </div>
  );
}

/**
 * An item: a button, or a link with `asChild` (an <a> or a Link). `active` sets aria-current. The icon, the text (cut
 * if it does not fit) and the count look the same in both: with `asChild` they go inside the link.
 */
export function SidebarItem({
  active = false,
  icon,
  count,
  asChild = false,
  className,
  children,
  ...props
}: React.ComponentProps<"button"> & { active?: boolean; icon?: React.ReactNode; count?: React.ReactNode; asChild?: boolean }) {
  const content = (text: React.ReactNode) => (
    <>
      {icon}
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {count !== undefined && <span className="ml-auto text-s text-fg-3 tabular-nums">{count}</span>}
    </>
  );
  const common = {
    "data-slot": "sidebar-item",
    "aria-current": active ? ("page" as const) : undefined,
    className: cn(
      "flex h-control w-full min-w-0 cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-m whitespace-nowrap text-fg-2 no-underline",
      "hover:bg-surface-2 hover:text-fg aria-[current=page]:bg-surface-3 aria-[current=page]:font-medium aria-[current=page]:text-fg",
      "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-3 aria-[current=page]:[&_svg]:text-fg",
      focusRing,
      className,
    ),
  };
  if (asChild) {
    // A single element (the link): it keeps its tag and its href, and receives the icon, the text and the count inside.
    if (!React.isValidElement<{ children?: React.ReactNode }>(children)) throw new Error("SidebarItem asChild: the child has to be an element (<a> or Link)");
    return (
      <li className="flex-none md:flex-auto">
        <Slot.Root {...common} {...props}>
          {React.cloneElement(children, undefined, content(children.props.children))}
        </Slot.Root>
      </li>
    );
  }
  return (
    <li className="flex-none md:flex-auto">
      <button type="button" {...common} {...props}>
        {content(children)}
      </button>
    </li>
  );
}
