// OikSys frame v1 · the script of a page of the shell that needs no data of its own (Noticias): the shared frame
// and the filters of the page. A filter is a group of buttons (data-ok-filter) that shows the items of one kind
// and says how many in the page's status line (data-ok-filter-status, with its words in data-ok-one and -many).
import { tableBoxes } from "./dom.js";
import { startFrame } from "./shell.js";

// A link kept from the previous interface: there «Cómo se conecta» was a part of Aplicaciones (/aplicaciones/#conexiones) and
// here it is a page. The two addresses are PAGES.aplicaciones and PAGES.conexiones, written here so that this
// script, which several pages share, imports nothing more (tests/frame-pages.test.mjs keeps them equal to pages.js).
const moved = location.pathname === "/next/aplicaciones/" && location.hash === "#conexiones" ? "/next/conexiones/" : null;
if (moved) location.replace(moved);

// The person's session, or null when the frame could not start (it then says why in the page) or the page is leaving.
export const session = moved ? null : await startFrame();

// A sentence that says «ask who administers» (data-ok-admins-named: the same sentence with {who}) names them once the
// BFF says who they are; until then, and if it cannot, the general sentence stays. Only a page that has one loads the model.
// The page does not wait for it: its filters work at once. An owner gives the permission: where there is something for them
// (data-ok-own) they read that instead. Somebody else who administers knows the place, and may not give it to themselves
// (data-ok-admins-there): nobody is told to ask themselves.
const named = session && document.querySelector("[data-ok-admins-named]"), own = session?.user?.is_owner === true ? document.querySelectorAll("[data-ok-own]") : [];
if (own.length) {
  for (const node of own) node.hidden = false;
  named?.remove();
  for (const other of document.querySelectorAll(".ok-standin-actions .is-primary:not([data-ok-own])")) other.classList.remove("is-primary");
} else if (named?.dataset.okAdminsNamed) {
  const { okAdminsNamed: sentence, okAdminsThere: there } = named.dataset, me = session.user?.can_manage_roles === true ? session.user.display_name : null;
  Promise.all([import("./admins-model.js"), import("./es.js")])
    .then(([{ nameAdministrators }, { default: T }]) => nameAdministrators(named, (me !== null && there) || sentence, T.admins, undefined, me), () => {});
}

// A table written in the document («Cómo se conecta»): in its phone form its box is not a stop of the keyboard.
tableBoxes();

// The filter of the page (Noticias, Guías) lives in the address, `?tipo=<kind>`: a chosen kind is a step of the
// history, so Back returns to the one before and a copied address opens filtered. «Todas» is the bare address. A
// kind the page does not offer is ignored.
const KIND = "tipo";
function show(filter, kind) {
  const buttons = [...filter.querySelectorAll("[data-ok-filter-value]")];
  const chosen = buttons.find((button) => button.dataset.okFilterValue === kind) ?? buttons[0];
  if (!chosen) return null;
  for (const button of buttons) button.setAttribute("aria-pressed", String(button === chosen));
  const value = chosen.dataset.okFilterValue;
  for (const item of document.querySelectorAll("[data-ok-kind]")) item.hidden = value !== "all" && item.dataset.okKind !== value;
  // A group (a month) with nothing left to show leaves with its heading.
  for (const group of document.querySelectorAll("[data-ok-filter-group]")) group.hidden = !group.querySelector("[data-ok-kind]:not([hidden])");
  // What the eye sees at once is said to a screen reader: how many are shown now (the page brings the words).
  const status = document.querySelector("[data-ok-filter-status]"), shown = document.querySelectorAll("[data-ok-kind]:not([hidden])").length;
  if (status) status.textContent = (shown === 1 ? status.dataset.okOne : status.dataset.okMany).replace("{n}", shown);
  return value;
}
const kindOf = () => new URLSearchParams(location.search).get(KIND) ?? "all";

if (session) {
  const [filter] = document.querySelectorAll("[data-ok-filter]");
  if (filter) {
    if (kindOf() !== "all") show(filter, kindOf());
    filter.addEventListener("click", (event) => {
      const chosen = event.target.closest("[data-ok-filter-value]");
      if (!chosen) return;
      const value = show(filter, chosen.dataset.okFilterValue);
      if (value === kindOf()) return;
      const query = new URLSearchParams(location.search);
      if (value === "all") query.delete(KIND); else query.set(KIND, value);
      // From the text of the query, not its count of entries: Safari 16 and earlier cannot count them, and the
      // address would lose the filter.
      const rest = query.toString();
      globalThis.history?.pushState?.(null, "", `${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`);
    });
    globalThis.addEventListener?.("popstate", () => show(filter, kindOf()));
  }
}
