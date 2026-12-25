// Shared piece the frame does not have today: a menu that opens from a button and is walked with the keyboard.
import { el } from "/srv/oiksys/public/_frame/v1/dom.js";
let serial = 0;
export function menuButton(label, entries) {
  const id = `probe-menu-${++serial}`;
  const button = el("button", { class: "ok-btn is-sm", type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-controls": id, "aria-label": label, text: "⋯" });
  const options = entries.map(({ text, disabled }) => el("button", { class: "probe-option", type: "button", role: "menuitem", tabindex: "-1", "aria-disabled": disabled ? "true" : null, text }));
  const menu = el("div", { id, class: "probe-menu", role: "menu", popover: "auto", "aria-label": label }, ...options);
  const usable = options.filter((_, i) => !entries[i].disabled);
  const place = () => {
    const from = button.getBoundingClientRect(), box = menu.getBoundingClientRect();
    const below = from.bottom + box.height + 4 <= innerHeight;
    menu.style.top = `${below ? from.bottom + 4 : from.top - box.height - 4}px`;
    menu.style.left = `${Math.max(8, Math.min(from.right - box.width, innerWidth - box.width - 8))}px`;
  };
  const show = (last = false) => { menu.showPopover(); place(); usable.at(last ? -1 : 0)?.focus(); };
  button.addEventListener("click", () => (menu.matches(":popover-open") ? menu.hidePopover() : show()));
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    show(event.key === "ArrowUp");
  });
  menu.addEventListener("toggle", (event) => {
    button.setAttribute("aria-expanded", String(event.newState === "open"));
    if (event.newState === "closed" && (menu.contains(document.activeElement) || document.activeElement === document.body)) button.focus();
  });
  menu.addEventListener("keydown", (event) => {
    event.stopPropagation();
    const at = usable.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (to !== undefined) { event.preventDefault(); usable.at(to % usable.length).focus(); }
    else if (event.key === "Tab") menu.hidePopover();
    else if (event.key.length === 1 && event.key !== " ") usable.find((option) => option.textContent.toLowerCase().startsWith(event.key.toLowerCase()))?.focus();
  });
  options.forEach((option, i) => option.addEventListener("click", () => {
    if (entries[i].disabled) return;
    menu.hidePopover();
    entries[i].run();
  }));
  return [button, menu];
}
