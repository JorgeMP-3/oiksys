// The page where whoever administers puts the key of the bot of the company. The key is here only while it is pasted: nothing gives it back.
import { ask } from "/_frame/v1/session.js";
import t from "./es.mjs";

const host = document.querySelector(".bot"), API = `/api${location.pathname}`, PROFILE = "/next/perfil/", PROGRAMS = "/equipo/?ver=ajustes&abre=programs";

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
const alert = (text, look = "is-warn") => el("p", { class: `ok-alert ${look}`, role: "status" }, el("span", {}, text));
const button = (label, press, look = "") => el("button", { type: press ? "button" : "submit", class: "ok-btn " + look, onclick: press }, label);
const link = (href, label, look = "") => el("a", { class: "ok-btn " + look, href }, label);
/** Does something once, with every button waiting, and paints how it is left. */
async function change(method, body, done) {
  for (const control of host.querySelectorAll("button, input")) control.disabled = true;
  let note = alert(done, "is-good");
  try {
    const { csrf_token: token } = await read("/auth/session");
    const response = await ask(API + "registration", { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": token }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) { const code = (await response.json()).error?.code; note = alert(Object.hasOwn(t.errors, code) ? t.errors[code] : t.errors.other, "is-bad"); }
  } catch { note = alert(t.errors.other, "is-bad"); }
  await load(note);
}

function keyForm(look) {
  const box = el("input", { class: "ok-input bot-key", id: "key", type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 120, "aria-describedby": "key-help" });
  document.addEventListener("oiksys:session-ended", () => { box.value = ""; }, { once: true });
  return el("form", { onsubmit(event) {
    event.preventDefault();
    const key = box.value.trim();
    box.value = "";
    if (key) change("PUT", { key }, t.kept);
  } }, el("div", { class: "ok-field" }, el("label", { for: "key" }, t.key), box, el("p", { class: "ok-meta", id: "key-help" }, t.help)), el("div", { class: "bot-do" }, button(t.keep, null, look)));
}
const steps = (one) => el("section", {}, el("h2", { class: "ok-h2" }, t.how), el("ol", { class: "bot-steps" }, one.steps.map((step) => el("li", {}, el("span", {}, step)))));

function takeOut() {
  const place = el("div", { class: "bot-do" });
  const first = () => { place.replaceChildren(button(t.out, () => { place.replaceChildren(el("p", {}, t.sure), button(t.yes, () => change("DELETE", null, t.gone)), button(t.no, () => { first(); place.querySelector("button").focus(); }, "is-quiet")); place.querySelector("button").focus(); }, "is-quiet")); };
  first();
  return place;
}
function company(one) {
  if (one.state === "none") return el("div", { class: "bot-two" }, steps(one), el("section", {}, el("p", { class: "bot-state" }, el("b", {}, t.none)), el("p", {}, t.why), keyForm("is-primary")));
  const well = one.state === "on", { messages, links } = one.wait, wait = well && (messages ? t.wait_messages(messages) : links && t.wait_links(links));
  return el("div", { class: "bot-two" },
    el("section", {}, !well && alert(t[one.state], "is-bad"), wait && alert(wait), el("p", { class: "bot-state" }, el("b", {}, well && !wait ? t.on : one.bot), well && !wait && el("bdi", {}, one.bot)), el("p", { class: "ok-meta" }, t.since(one.since)),
      well && el("div", { class: "bot-do" }, link(PROFILE, t.mine, "is-primary"), link(one.open, t.open), link(PROGRAMS, t.programs, "is-quiet")),
      well ? el("details", {}, el("summary", {}, t.other), el("p", {}, t.warn), keyForm(""), takeOut()) : [el("p", {}, t.warn), keyForm("is-primary"), takeOut()]),
    !well && steps(one));
}

/** Reads and paints everything. `note`: what has just happened, said above. */
async function load(note) {
  host.setAttribute("aria-busy", "true");
  try {
    const me = await read(API + "me"), one = me.administers && await read(API + "registration");
    host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title(me.program)))), ...[note, one ? company(one) : el("section", {}, el("p", { class: "bot-state" }, t.person), el("div", { class: "bot-do" }, link(PROFILE, t.profile, "is-primary")))].filter(Boolean));
  } catch (error) {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, error.status === 403 ? t.forbidden : t.unread), button(t.retry, () => load())));
  } finally { host.removeAttribute("aria-busy"); }
}

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
load();
