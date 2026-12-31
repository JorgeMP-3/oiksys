// The page where a person connects their mailbox, and whoever administers the ones of the company.
// What is pasted leaves the field before it is sent, and nothing of it stays in the browser.
import { ask } from "/_frame/v1/session.js";
import t from "./es.mjs";

const host = document.querySelector(".mail"), [, path] = location.pathname.split("/"), API = `/api/${path}/_key/`, AGENT = "/next/perfil/?ver=agente";

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value != null && value !== false) node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
}
async function read(url) {
  const response = await ask(url);
  if (!response.ok) throw Object.assign(Error(), { status: response.status });
  return response.json();
}
/** Asks for a change and gives what there is after it, or the code of why not. */
async function change(url, method, body) {
  try {
    const { csrf_token: token } = await read("/auth/session");
    const response = await ask(url, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": token }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const said = await response.json();
    return response.ok ? { said } : { code: said.error?.code };
  } catch { return { code: "other" }; }
}
const alert = (text, look = "is-warn") => el("p", { class: `ok-alert ${look}`, role: "status" }, el("span", {}, text));
const button = (label, press, look = "") => el("button", { type: press ? "button" : "submit", class: "ok-btn " + look, onclick: press }, label);

/** Does something once, with every button waiting, and paints how it is left. */
async function press(url, method, body, done) {
  for (const control of host.querySelectorAll("button, input")) control.disabled = true;
  const { said, code } = await change(API + url, method, body);
  await load(code ? alert(Object.hasOwn(t.errors, code) ? t.errors[code] : t.errors.other, "is-bad") : said.still_works ? alert(`${done} ${t.still}`) : done && alert(done, "is-good"));
}
/** The address and the key of a mailbox. `fixed`: which one it is, when only its key changes. */
function connecting({ url, id, address, fixed, label, more }) {
  const box = el("input", { class: "ok-input", id: id + "-address", type: "email", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 254, value: address, readonly: fixed });
  const key = el("input", { class: "ok-input mail-key", id: id + "-key", type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", required: true, maxlength: 255 });
  document.addEventListener("oiksys:session-ended", () => { key.value = ""; }, { once: true });
  return el("form", { onsubmit(event) {
    event.preventDefault();
    const body = { address: box.value.trim(), key: key.value.trim() };
    key.value = "";
    if (body.key) press(url, "PUT", body, t.done);
  } }, el("div", { class: "ok-field" }, el("label", { for: box.id }, label), box), el("div", { class: "ok-field" }, el("label", { for: key.id }, t.key), key), el("div", { class: "mail-do" }, button(t.connect, null, "is-primary"), more));
}

function sending(state) {
  const s = t.sending, active = state === "connected", available = ["not_connected", "reconnect"].includes(state);
  return el("div", { class: "mail-send" }, el("h2", { class: "ok-h2" }, active ? s.connected : s.waiting),
    el("p", {}, active ? s.connectedNote : s[state] ?? s.unavailable),
    active ? button(s.disconnect, () => press("send", "DELETE", null, s.gone), "is-quiet")
      : available && button(s.connect, () => press("send", "PUT", null, s.ready)));
}

function mine(me) {
  const steps = [el("h2", { class: "ok-h2" }, t.steps), el("ol", {}, me.steps.map((step) => el("li", {}, step)))];
  const form = (more) => connecting({ url: "me", id: "mine", address: me.address ?? me.suggested ?? "", label: t.address, more });
  const cut = () => button(t.disconnect, () => press("me", "DELETE", null, t.gone));
  if (me.state !== "connected") return el("section", {}, me.state === "reconnect" ? alert(t.lost) : el("p", { class: "mail-state" }, el("b", {}, t.none)), el("p", {}, t.why), steps, form(me.state === "reconnect" && cut()), el("p", { class: "ok-meta" }, me.limit === "oiksys" && t.limit));
  const other = button(t.change, () => { part.replaceChildren(...steps, form(button(t.cancel, () => load(), "is-quiet"))); part.querySelector(".mail-key").focus(); });
  const part = el("section", {}, el("p", { class: "mail-state" }, el("b", {}, t.connected(me.address))), el("p", { class: "ok-meta" }, t.until(me.until)),
    el("p", { class: "mail-ask" }, t.ask, el("b", {}, t.example)), el("p", {}, t.allow), el("div", { class: "mail-do" }, el("a", { class: "ok-btn is-primary", href: AGENT }, t.agent), other, cut()), sending(me.send));
  return part;
}
const side = (me) => el("aside", { class: "mail-side" }, el("h2", { class: "ok-h2" }, t.reads.title), el("ul", {}, t.reads.lines(me.days).map((line) => el("li", {}, line))),
  me.shared.length > 0 && [el("h2", { class: "ok-h2" }, t.shared.title), el("ul", {}, me.shared.map((one) => el("li", {}, one.address + t.shared.state[one.state])))]);

/** The mailboxes of the company. Whoever reads one and is no longer in the team stays in the list, so that it can be taken from them. */
function company({ mailboxes, left }, users) {
  const c = t.company, team = users.filter((one) => !one.is_guest).map((one) => [one.id, one.display_name]), known = new Set(team.map(([id]) => id));
  const box = (one) => el("article", { class: "mail-box" }, el("h3", { class: "ok-h3" }, one.address), el("p", {}, c.state[one.state](one.until)),
    el("fieldset", { class: "mail-readers" }, el("legend", {}, c.readers), [...team, ...one.readers.filter((id) => !known.has(id)).map((id) => [id, c.someone])].map(([id, name]) =>
      el("label", {}, el("input", { type: "checkbox", checked: one.readers.includes(id), onchange: (event) => press(`shared/${one.id}/readers/${id}`, event.target.checked ? "PUT" : "DELETE") }), name))),
    one.state === "connected" ? null : connecting({ url: "shared", id: "box-" + one.id, address: one.address, fixed: true, label: c.address }),
    el("div", { class: "mail-do" }, button(c.remove, () => press("shared/" + one.id, "DELETE", null, t.gone), "is-quiet")));
  const add = el("details", { class: "mail-add" }, el("summary", {}, c.add), connecting({ url: "shared", id: "new", address: "", label: c.address }));
  return el("section", { class: "mail-company" }, el("h2", { class: "ok-h2" }, c.title), el("p", {}, c.text), mailboxes.map(box), add,
    left.length > 0 && [el("h3", { class: "ok-h3" }, c.left), el("p", {}, c.leftText), el("ul", {}, left.map((one) => el("li", {}, c.line(one.address, one.at))))]);
}

/** Reads and paints everything. `note`: what has just happened, said above. */
async function load(note) {
  host.setAttribute("aria-busy", "true");
  try {
    const me = await read(API + "me");
    const others = me.administers && await Promise.all([read(API + "shared"), read("/api/admin/people")]).then(([list, { users }]) => company(list, users), () => alert(t.company.unread));
    host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...[note, me.taken && alert(t.taken(me.taken)), el("div", { class: "mail-two" }, mine(me), side(me)), others].filter(Boolean));
  } catch (error) {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, error.status === 403 ? t.forbidden : t.unread), button(t.retry, () => load())));
  } finally { host.removeAttribute("aria-busy"); }
}

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
load();
