import { el } from "/srv/oiksys/public/_frame/v1/dom.js";
let serial = 0;
export function menuButton(label, entries) {
  const id = "tray-" + ++serial;
  const trigger = el("button", {
    id: id + "-trigger", class: "ok-btn is-sm", type: "button", "aria-label": label,
    "aria-haspopup": "menu", "aria-controls": id, "aria-expanded": "false", text: "⋯",
  });
  const items = entries.map(({ text, disabled }) =>
    el("div", { role: "menuitem", tabindex: "-1", "aria-disabled": disabled ? "true" : null, text }),
  );
  const menu = el("div", { role: "menu", id, "aria-labelledby": trigger.id }, ...items);
  const panel = el("div", { "data-popover": "", "data-align": "end", "aria-hidden": "true" }, menu);
  const root = el("div", { class: "dropdown-menu tray-menu" }, trigger, panel);
  // Dispatch after Basecoat closes the popup, so a reordered row can reclaim focus.
  root.addEventListener("click", event => {
    const item = entries[items.indexOf(event.target.closest('[role="menuitem"]'))];
    if (item && !item.disabled) item.run();
  });
  return [root];
}
