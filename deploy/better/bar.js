// The bar over the sample: «Antes | Después», and what changes on this screen, each proposal with its switch.
const data = JSON.parse(document.getElementById("bt-data").textContent), { t, side, company } = data, bar = document.querySelector(".bt-bar");
const off = new Set(data.off), roles = bar.querySelector("[data-roles]");
const make = (tag, own = {}, ...inside) => { const one = document.createElement(tag); for (const [key, value] of Object.entries(own)) key in one ? (one[key] = value) : one.setAttribute(key, value); one.append(...inside); return one; };
const keep = (name, value) => { document.cookie = `${name}=${value}; Path=/; SameSite=Lax; Max-Age=2592000`; };
// The address without what the sample itself put there.
const again = () => location.reload();

// What changes here: the ones of this company whose address is this one. Those without an address change every screen.
// What only changes on the phone is not of this screen on a computer, and the other way round.
const phone = matchMedia("(max-width: 59.99rem)").matches, here = data.proposals.filter(({ where, only }) => (!only || (only === "phone") === phone) && (!where || where.some((one) => { const [of, path] = one.includes(":") ? one.split(":") : ["", one]; return (!of || of === company) && new RegExp(path).test(location.pathname + location.search); })));
const rest = data.proposals.filter((one) => !here.includes(one)), on = here.filter(({ id }) => !off.has(id)).length, some = side === "after" && off.size > 0;

const sides = make("div", { className: "bt-sides", role: "group", ariaLabel: t.sides });
for (const id of ["before", "after"]) sides.append(make("button", { type: "button", ariaPressed: String(side === id), textContent: t[id], // By the door, that lets in the same person on the other side and comes back to this screen.
  onclick: () => { if (side !== id) location.replace(`/better/go?lado=${id === "before" ? "antes" : "despues"}&a=${encodeURIComponent(location.pathname + location.search + location.hash)}`); } }));

const sheet = make("dialog", { className: "bt-sheet", ariaLabel: t.title });
const line = ({ id, fault, name, short, note }) => {
  const box = make("input", { type: "checkbox", checked: !off.has(id), disabled: side === "before" });
  box.setAttribute("role", "switch");
  box.addEventListener("change", () => { off[box.checked ? "delete" : "add"](id); keep("better-off", [...off].join(".")); sheet.dataset.changed = ""; });
  return make("li", {}, make("label", {}, make("span", {}, make("b", { textContent: name }), make("small", { textContent: fault ? `${t.fault} ${short}` : short }), ...(note ? [make("small", { className: "bt-not", textContent: note })] : [])), box));
};
const list = (all) => make("ul", {}, ...all.map(line));
const who = roles.options.length ? make("label", { className: "bt-who" }, t.role, make("select", { onchange: (event) => location.assign("/next/?rol=" + encodeURIComponent(event.target.value)) }, ...[...roles.options].map((one) => { const own = one.cloneNode(true); own.selected = one.hasAttribute("selected"); return own; }))) : "";
const said = make("p", { className: "bt-said", role: "status" });
const restart = make("button", { type: "button", textContent: t.restart, onclick: async () => {
  restart.disabled = true;
  const done = await fetch("/auth/session").then((answer) => answer.json()).then(({ csrf_token: token }) => fetch("/demo/restart", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": token }, body: "{}" })).then((answer) => answer.ok, () => false);
  restart.disabled = false;
  if (!done) { said.textContent = t.restartFailed; return; }
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith("ok:draft:")) sessionStorage.removeItem(key); } catch { /* private mode */ }
  location.assign("/next/");
} });
// Another menu while this page is open, as when somebody changes what this person may open: the door turns it round, and the
// page is told what the browser tells it when somebody comes back to it.
// It waits a little, because what is written in a window of the page cannot be left to press here.
const SOON = "better-soon", soon = make("p", { className: "bt-soon", role: "status" });
const turn = () => {
  document.cookie = /(?:^|;\s*)better-menu=1/.test(document.cookie) ? "better-menu=; Path=/; Max-Age=0" : "better-menu=1; Path=/; SameSite=Lax; Max-Age=3600";
  sessionStorage.removeItem(SOON);
  soon.textContent = "";
  document.dispatchEvent(new Event("visibilitychange"));
};
const wait = () => { const at = Number(sessionStorage.getItem(SOON)); if (at) { soon.textContent = t.menuSoon; setTimeout(turn, Math.max(0, at - Date.now())); } };
const menu = make("button", { type: "button", textContent: t.menu, onclick: () => { if (!sessionStorage.getItem(SOON)) { sessionStorage.setItem(SOON, String(Date.now() + 15_000)); wait(); } sheet.close(); } });
wait();
// Two platforms, and a period with days missing: the invented ads have neither, and it is where the figures mislead.
const isOdd = /(?:^|;\s*)better-odd=1/.test(document.cookie);
const odd = make("button", { type: "button", textContent: isOdd ? t.even : t.odd, onclick: () => { document.cookie = isOdd ? "better-odd=; Path=/; Max-Age=0" : "better-odd=1; Path=/; SameSite=Lax; Max-Age=86400"; again(); } });
sheet.append(
  make("header", {}, make("h2", { textContent: here.length ? (here.length === 1 ? t.one : t.many.replace("{n}", here.length)) : t.none }), make("button", { type: "button", className: "bt-close", ariaLabel: t.close, textContent: "✕", onclick: () => sheet.close() })),
  make("p", { className: "bt-about", textContent: side === "before" ? t.aboutBefore : some ? t.aboutSome : t.aboutAfter }),
  list(here),
  ...(rest.length ? [make("details", {}, make("summary", { textContent: t.rest.replace("{n}", rest.length) }), list(rest))] : []),
  make("div", { className: "bt-end" }, who, ...(here.some(({ id }) => id === "kept") ? [menu, make("small", { textContent: t.menuAbout })] : []), ...(here.some(({ id }) => id === "figures") ? [odd, make("small", { textContent: t.oddAbout })] : []), restart), said);
// Each switch is one change; the page is drawn again once, when the window closes.
sheet.addEventListener("close", () => { if ("changed" in sheet.dataset) again(); });
sheet.addEventListener("click", (event) => { if (event.target === sheet) sheet.close(); });
// Escape and the keys of the page do not go under the window.
sheet.addEventListener("keydown", (event) => event.stopPropagation());

const open = make("button", { type: "button", className: "bt-open", ariaHasPopup: "dialog", onclick: () => sheet.showModal() }, make("span", { textContent: t.what }), make("b", { textContent: some && here.length ? t.some.replace("{on}", on).replace("{n}", here.length) : String(here.length) }));
// The way back to the list, that keeps where they were. Another company has it at the door of the first one (gate.mjs).
bar.append(make("a", { className: "bt-back", href: "/muestra/", ariaLabel: t.backTo, textContent: t.back }), sides, open, sheet, soon);
// A page kept by the browser may be of the other side.
addEventListener("pageshow", (event) => { if (event.persisted && (/(?:^|;\s*)better-side=(\w+)/.exec(document.cookie)?.[1] ?? "after") !== side) again(); });
