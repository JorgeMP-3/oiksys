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

/** Does something once, with every button waiting, and paints how it is left. `whom`: the provider that answers, by its name. `row`: the provider beside which it is said, and not above. */
async function press(url, method, body, done, whom = t.mail, row = null) {
  for (const control of host.querySelectorAll("button, input")) control.disabled = true;
  const { said, code } = await change(API + url, method, body);
  // What it showed is not what there is now: they choose again, with what there is in sight.
  if (code === "choose_provider") for (const one of tried.values()) one.provider = "";
  const wrong = Object.hasOwn(t.errors, code ?? "") ? t.errors[code] : t.errors.other;
  await load(code ? alert(typeof wrong === "string" ? wrong : wrong(whom), "is-bad") : said.still_works ? alert(`${done} ${t.still}`) : done && alert(done, "is-good"), row);
  return !code;
}
// What was being connected when it did not work: which provider and which address. Never the key.
const tried = new Map();
/**
 * Where the mail is, its address and its key. **Its person says where before there is a place for a key,** and reads to which servers it goes.
 * `providers`, the ones allowed; `chosen`, the one of now; `fixed`: which mailbox it is, when only its key changes; `steps`, how a key is made where this page does not know it.
 */
function connecting({ url, id, address, providers, chosen, fixed, label, steps, more }) {
  const last = tried.get(id) ?? {}, rest = el("div", { class: "mail-rest" }), box = el("input", { class: "ok-input", id: id + "-address", type: "email", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 254, value: fixed ? address : last.address ?? address, readonly: fixed });
  const key = el("input", { class: "ok-input mail-key", id: id + "-key", type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", required: true, maxlength: 255, "aria-describedby": id + "-goes" });
  document.addEventListener("oiksys:session-ended", () => { key.value = ""; }, { once: true });
  let to = null;
  const choose = (one) => {
    to = one;
    // What was pasted for one provider is not for another.
    key.value = "";
    // Where it goes, before how it is made and before there is a place for it.
    rest.replaceChildren(el("p", { class: "mail-goes", id: id + "-goes" }, t.goes(one.servers)), el("h2", { class: "ok-h2" }, t.steps), el("ol", {}, (t.how[one.id] ?? steps).map((step) => el("li", {}, step))),
      el("div", { class: "ok-field" }, el("label", { for: box.id }, label), box), el("div", { class: "ok-field" }, el("label", { for: key.id }, t.key), key, one.limit === "oiksys" && el("p", { class: "ok-meta" }, t.limit)),
      el("div", { class: "mail-do" }, button(t.connect, null, "is-primary"), more));
  };
  const now = providers.find((one) => one.id === (last.provider ?? chosen)) ?? (providers.length === 1 ? providers[0] : null);
  if (now) choose(now); else if (more) rest.replaceChildren(el("div", { class: "mail-do" }, more));
  return el("form", { async onsubmit(event) {
    event.preventDefault();
    const body = { provider: to?.id, stamp: to?.stamp, address: box.value.trim(), key: key.value.trim() };
    key.value = "";
    if (!to || !body.key) return;
    tried.set(id, { provider: body.provider, address: body.address });
    if (await press(url, "PUT", body, t.done, to.name)) tried.delete(id);
  } }, providers.length > 1 ? el("fieldset", { class: "mail-choice" }, el("legend", {}, t.which), providers.map((one) => el("label", {}, el("input", { type: "radio", name: id + "-provider", value: one.id, required: true, checked: one === now, onchange: () => choose(one) }), el("span", {}, one.name))))
    : el("p", { class: "mail-one" }, t.only, el("b", {}, providers[0].name)), rest);
}

function sending(state, whom) {
  const s = t.sending, active = state === "connected", available = ["not_connected", "reconnect"].includes(state);
  return el("div", { class: "mail-send" }, el("h2", { class: "ok-h2" }, active ? s.connected : s.waiting),
    el("p", {}, active ? s.connectedNote : s[state] ?? s.unavailable),
    active ? button(s.disconnect, () => press("send", "DELETE", null, s.gone), "is-quiet")
      : available && button(s.connect, () => press("send", "PUT", null, s.ready, whom)));
}

function mine(me) {
  const form = (more) => (me.providers.length ? connecting({ url: "me", id: "mine", address: me.address ?? me.suggested ?? "", providers: me.providers, chosen: me.provider?.id, label: t.address, steps: me.steps, more }) : el("div", {}, el("p", {}, me.administers ? t.noProviderYet : t.noProvider), more));
  const cut = () => button(t.disconnect, () => press("me", "DELETE", null, t.gone));
  if (me.state !== "connected") return el("section", {}, me.state === "reconnect" ? alert(t.lost) : el("p", { class: "mail-state" }, el("b", {}, t.none)), el("p", {}, t.why), form(me.state === "reconnect" && cut()));
  const other = button(t.change(me.providers.length > 1), () => { part.replaceChildren(form(button(t.cancel, () => { tried.delete("mine"); load(); }, "is-quiet"))); (part.querySelector("input:checked") ?? part.querySelector("input, button"))?.focus(); });
  const part = el("section", {}, el("p", { class: "mail-state" }, el("b", {}, t.connected(me.address))), el("p", { class: "ok-meta" }, `${t.at(me.provider.name)} ${t.until(me.until)}`),
    el("p", { class: "mail-ask" }, t.ask, el("b", {}, t.example)), el("p", {}, t.allow), el("div", { class: "mail-do" }, el("a", { class: "ok-btn is-primary", href: AGENT }, t.agent), other, cut()), sending(me.send, me.provider.name));
  return part;
}
const side = (me) => el("aside", { class: "mail-side" }, el("h2", { class: "ok-h2" }, t.reads.title), el("ul", {}, t.reads.lines(me.days).map((line) => el("li", {}, line))),
  me.shared.length > 0 && [el("h2", { class: "ok-h2" }, t.shared.title), el("ul", {}, me.shared.map((one) => el("li", {}, one.address + t.shared.state[one.state])))]);

/** Which providers the people can choose. Whoever administers reads their servers, and what ends with each one before taking it off. */
function allowing({ providers }, note, pressed) {
  const c = t.allowing;
  return el("section", { class: "mail-company" }, el("h2", { class: "ok-h2" }, c.title), el("p", {}, c.text), providers.map((one) => {
    // Its servers under its name, unless they are its name.
    const id = "provider-" + one.id, where = one.servers.join(" · "), box = el("input", { type: "checkbox", checked: one.allowed, "aria-labelledby": id, "aria-describedby": id + "-at" });
    const row = el("div", { class: "mail-provider" }, el("label", {}, box, el("span", {}, el("b", { id }, one.name), where !== one.name && el("small", { id: id + "-at" }, where))), one.connected > 0 && el("span", { class: "ok-meta" }, c.connected(one.connected)));
    if (note && pressed === one.id) row.append(note);
    const send = (yes) => press("providers/" + one.id, yes ? "PUT" : "DELETE", null, yes ? c.on(one.name) : c.off(one.name), t.mail, one.id);
    box.addEventListener("change", () => {
      if (box.checked || !one.connected) return send(box.checked);
      const back = () => { box.checked = true; asks.remove(); box.focus(); }, asks = el("div", { class: "mail-asks", role: "group", "aria-label": c.title }, el("p", {}, c.ends(one.name, one.connected)), el("div", { class: "mail-do" }, button(c.cut(one.name, one.connected), () => send(false)), button(t.cancel, back, "is-quiet")));
      // Until they say yes it goes on allowed, and it says so.
      box.checked = true;
      row.querySelector(".mail-asks")?.remove();
      row.append(asks);
      asks.querySelector("button").focus();
    });
    return row;
  }));
}
/** The mailboxes of the company. Whoever reads one and is no longer in the team stays in the list, so that it can be taken from them. */
function company({ mailboxes, left }, users, { providers, steps }) {
  const c = t.company, team = users.filter((one) => !one.is_guest).map((one) => [one.id, one.display_name]), known = new Set(team.map(([id]) => id));
  const box = (one) => el("article", { class: "mail-box" }, el("h3", { class: "ok-h3" }, one.address), el("p", {}, c.state[one.state](one.until)),
    el("fieldset", { class: "mail-readers" }, el("legend", {}, c.readers), [...team, ...one.readers.filter((id) => !known.has(id)).map((id) => [id, c.someone])].map(([id, name]) =>
      el("label", {}, el("input", { type: "checkbox", checked: one.readers.includes(id), onchange: (event) => press(`shared/${one.id}/readers/${id}`, event.target.checked ? "PUT" : "DELETE") }), name))),
    one.state === "connected" ? null : providers.length > 0 && connecting({ url: "shared", id: "box-" + one.id, address: one.address, providers, chosen: one.provider, fixed: true, label: c.address, steps }),
    el("div", { class: "mail-do" }, button(c.remove, () => press("shared/" + one.id, "DELETE", null, t.gone), "is-quiet")));
  const add = providers.length > 0 && el("details", { class: "mail-add", open: tried.has("new") }, el("summary", {}, c.add), connecting({ url: "shared", id: "new", address: "", providers, label: c.address, steps }));
  return el("section", { class: "mail-company" }, el("h2", { class: "ok-h2" }, c.title), el("p", {}, c.text), mailboxes.map(box), add,
    left.length > 0 && [el("h3", { class: "ok-h3" }, c.left), el("p", {}, c.leftText), el("ul", {}, left.map((one) => el("li", {}, c.line(one.address, one.at))))]);
}

/** Reads and paints everything. `note`: what has just happened, said above or, with `row`, beside that provider. */
async function load(note, row = null) {
  host.setAttribute("aria-busy", "true");
  try {
    const me = await read(API + "me");
    const others = me.administers && await Promise.all([read(API + "shared"), read("/api/admin/people"), read(API + "providers")]).then(([list, { users }, all]) => [allowing(all, note, row), company(list, users, me)], () => [row && note, alert(t.company.unread)].filter(Boolean));
    host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...[row === null && note, me.taken && alert(t.taken(me.taken)), el("div", { class: "mail-two" }, mine(me), side(me)), others && el("div", { class: "mail-admin" }, others)].filter(Boolean));
    // Whoever goes on with the keyboard is where they were.
    if (row !== null) host.querySelector(`[aria-labelledby="provider-${CSS.escape(row)}"]`)?.focus();
  } catch (error) {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, error.status === 403 ? t.forbidden : t.unread), button(t.retry, () => load())));
  } finally { host.removeAttribute("aria-busy"); }
}

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
load();
