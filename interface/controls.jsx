// The controls of the kit, as the screens of the portal use them: one place for what the kit does not bring (a menu that
// is a sheet on the phone, the mark of what does not exist yet). Nothing here knows what a row or a client is.
import { useRef, useState, useSyncExternalStore } from "react";
import { Button as KitButton, buttonClass } from "@oiksys/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@oiksys/ui/components/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@oiksys/ui/components/dropdown-menu";
import ICONS from "ok:icons";
import T from "../public/_frame/v1/es-work.js";

/** An icon of the frame. Its shapes are the repository's own markup, never data. */
export const Icon = ({ name }) => <svg className="ok-ic" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS.apps }} />;

/** A label, underlined with dots when what it does needs something that does not exist yet. */
export const Label = ({ needs, children }) => (needs ? <span className="ok-needs">{children}</span> : children);

export const Button = ({ needs = null, icon, only = false, label, children, ...props }) => (
  <KitButton {...props} size={only ? "icon" : props.size} aria-label={only ? label : undefined} title={only ? label : undefined}>
    {icon && <Icon name={icon} />}{!only && <Label needs={needs}>{children ?? label}</Label>}
  </KitButton>
);
export const LinkButton = ({ variant, icon, children, ...props }) => <a {...props} className={buttonClass({ variant, className: props.className })}>{children}{icon && <Icon name={icon} />}</a>;

const narrow = matchMedia("(max-width: 45rem)");
const listen = (tell) => { narrow.addEventListener("change", tell); return () => narrow.removeEventListener("change", tell); };
/** Whether this screen is a phone's: menus and questions then rise from below. */
export const useNarrow = () => useSyncExternalStore(listen, () => narrow.matches);

/**
 * A question or a short form: in the middle of a wide screen, and from below on a phone. The kit gives the focus back
 * only to a trigger of its own, and these are opened from anywhere: it goes back to what had it, or to the title.
 */
export function Ask({ open, onOpenChange, title, text, children, onCloseAutoFocus }) {
  const from = useRef(null);
  const giveBack = (event) => {
    onCloseAutoFocus?.(event);
    if (event.defaultPrevented) return;
    event.preventDefault();
    (from.current?.isConnected && from.current !== document.body ? from.current : document.querySelector(".ok-panel-title") ?? document.querySelector(".ok-band-title"))?.focus({ preventScroll: true });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ok-ask" closeLabel={T.close} onOpenAutoFocus={() => { from.current = document.activeElement; }} onCloseAutoFocus={giveBack} {...(text ? {} : { "aria-describedby": undefined })}>
        <DialogTitle className="ok-ask-title">{title}</DialogTitle>
        {text && <DialogDescription className="ok-ask-text">{text}</DialogDescription>}
        {children}
      </DialogContent>
    </Dialog>
  );
}
export const AskEnd = ({ children }) => <div className="ok-ask-end"><DialogClose asChild><KitButton>{T.cancel}</KitButton></DialogClose>{children}</div>;

/**
 * A button that opens a list of things to do. `items`: { id, label, hint?, icon?, needs?, danger?, href?, run }.
 * What is chosen can take away the row the button is in, so the focus goes where the page says and not to the button.
 */
export function Menu({ trigger, title, items, align = "end" }) {
  const [open, setOpen] = useState(false), chosen = useRef(false), phone = useNarrow();
  const choose = (item) => { chosen.current = true; setOpen(false); item.run?.(); };
  const keep = (event) => { if (chosen.current) event.preventDefault(); chosen.current = false; };
  const inside = (item) => <>{item.icon && <Icon name={item.icon} />}<Label needs={item.needs}>{item.label}</Label>{item.hint && <small>{item.hint}</small>}</>;
  if (phone) {
    return (
      <>
        {trigger({ onClick: () => setOpen(true), "aria-haspopup": "dialog", "aria-expanded": open })}
        <Ask open={open} onOpenChange={setOpen} title={title} onCloseAutoFocus={keep}>
          <ul className="ok-choices-list">
            {items.map((item) => <li key={item.id}>{item.href ? <a href={item.href} target={item.out ? "_blank" : undefined} rel={item.out ? "noopener" : undefined}>{inside(item)}</a> : <button type="button" data-danger={item.danger || undefined} onClick={() => choose(item)}>{inside(item)}</button>}</li>)}
          </ul>
        </Ask>
      </>
    );
  }
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{trigger({})}</DropdownMenuTrigger>
      <DropdownMenuContent className="ok-menu-list" align={align} aria-label={title} onCloseAutoFocus={keep}>
        {items.map((item) => <DropdownMenuItem key={item.id} variant={item.danger ? "danger" : "default"} asChild={Boolean(item.href)} onSelect={() => !item.href && choose(item)}>
          {item.href ? <a href={item.href} target={item.out ? "_blank" : undefined} rel={item.out ? "noopener" : undefined}>{inside(item)}</a> : inside(item)}
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
