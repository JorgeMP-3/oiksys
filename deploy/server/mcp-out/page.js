// The page where a person connects their account of a program, and where whoever administers registers OikSys in it.
// Nothing of a key is ever here. What is kept is a secret of this tab, so that only it can end what it began.
import { ask } from "/_frame/v1/session.js";
import t from "./es.mjs";

const host = document.querySelector(".account"), [, path] = location.pathname.split("/"), PAGE = `/${path}/_key/`, API = `/api${PAGE}`, AGENT = "/next/perfil/?ver=agente", PROGRAMS = "/equipo/?ver=ajustes&abre=programs";
const KEPT = `oiksys.sign-in.${path}`, B64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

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
    const response = await ask(API + url, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": token }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const said = await response.json();
    return response.ok ? { said } : { code: said.error?.code };
  } catch { return { code: "other" }; }
}
const failed = (code) => alert(Object.hasOwn(t.errors, code) ? t.errors[code] : t.errors.other, "is-bad");
const alert = (text, look = "is-warn") => el("p", { class: `ok-alert ${look}`, role: "status" }, el("span", {}, text));
const button = (label, press, look = "") => el("button", { type: press ? "button" : "submit", class: "ok-btn " + look, onclick: press }, label);
const hold = () => { for (const control of host.querySelectorAll("button, input")) control.disabled = true; };
/** Does something once, with every button waiting, and paints how it is left. */
async function press(url, method, body, done) {
  hold();
  const { code } = await change(url, method, body);
  await load(code ? failed(code) : alert(done, "is-good"));
}
async function connect(messages = false) {
  hold();
  const secret = B64(crypto.getRandomValues(new Uint8Array(32))), mark = B64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))));
  const { said, code } = await change(messages ? "messages" : "me", "POST", { mark });
  if (code) return load(failed(code));
  sessionStorage.setItem(KEPT, secret);
  location.assign(said.go);
}
/** What the program sent back with the person. It leaves the address, and the history, before anything else. */
async function comingBack() {
  const given = new URLSearchParams(location.search), secret = sessionStorage.getItem(KEPT);
  sessionStorage.removeItem(KEPT);
  history.replaceState(null, "", PAGE);
  // Its code is only a word of the program, that whoever helps needs. It came in an address that anybody can write, so it is shown only if it looks like one.
  const said = given.get("error") ?? "", why = /^[a-z_]{1,40}$/.test(said) && said !== "access_denied" ? " " + t.said(said) : "";
  if (given.has("error") || !given.get("code")) return load(alert(t.not_connected + why));
  const { code } = secret ? await change("me", "PUT", { code: given.get("code"), state: given.get("state") ?? "", secret }) : { code: "sign_in_over" };
  return load(code ? failed(code) : alert(t.done, "is-good"));
}

function mine(me) {
  const cut = () => button(t.disconnect, () => press("me", "DELETE", null, t.gone(me.program)), "is-quiet"), join = () => button(t.connect(me.program), () => connect(), "is-primary");
  if (me.state === "not_ready") return el("section", {}, el("p", { class: "account-state" }, el("b", {}, t.none)), el("p", {}, me.administers ? t.register : t.wait(me.program)));
  const warning = me.unverified_account && alert(t.unverified(me.program));
  if (me.state !== "connected") return el("section", {}, me.state === "reconnect" ? alert(t.lost(me.program)) : el("p", { class: "account-state" }, el("b", {}, t.none)), el("p", {}, t.why(me.program)), warning, el("div", { class: "account-do" }, join(), me.state === "reconnect" && cut()));
  return el("section", {}, el("p", { class: "account-state" }, el("b", {}, t.connected(me.program)), me.account && el("bdi", {}, me.account)), el("p", { class: "ok-meta" }, t.until(me.until)),
    warning, el("p", {}, t.allow), el("div", { class: "account-do" }, el("a", { class: "ok-btn is-primary", href: AGENT }, t.agent), cut()),
    me.messages === true && el("p", {}, t.enabled),
    me.messages === false && el("p", {}, t.profiles),
    me.messages === false && el("div", { class: "account-do" }, button(t.messages, () => connect(true))));
}
const side = (me) => el("aside", { class: "account-side" }, el("h2", { class: "ok-h2" }, t.reads.title), el("ul", {}, t.reads.lines(me.program, me.read_only).map((line) => el("li", {}, line))));

function company(registration, program) {
  const c = t.company, field = (id, label, more = {}) => { const box = el("input", { class: "ok-input", id, type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 512, ...more }); return { box, node: el("div", { class: "ok-field" }, el("label", { for: id }, label), box) }; };
  const client = field("client", c.client, { value: registration.client_id ?? "" }), secret = field("secret", c.secret, { class: "ok-input account-key" });
  const form = el("form", { onsubmit(event) {
    event.preventDefault();
    const body = { client_id: client.box.value.trim(), client_secret: secret.box.value.trim() };
    secret.box.value = "";
    if (body.client_secret) press("registration", "PUT", body, c.kept);
  } }, client.node, secret.node, el("div", { class: "account-do" }, button(c.keep, null, registration.client_id ? "" : "is-primary")));
  document.addEventListener("oiksys:session-ended", () => { secret.box.value = ""; }, { once: true });
  const how = [el("ol", {}, registration.steps.map((step) => el("li", {}, step))), el("p", {}, c.back), el("p", {}, el("code", { class: "account-address" }, registration.return_address)), form];
  return el("section", { class: "account-company" }, el("h2", { class: "ok-h2" }, c.title(program)), registration.client_id
    ? [el("p", {}, c.registered(registration.since), " ", el("a", { href: PROGRAMS }, c.actions)), el("details", {}, el("summary", {}, c.other), el("p", {}, c.warn), how)] : how);
}

/** Reads and paints everything. `note`: what has just happened, said above. */
async function load(note) {
  host.setAttribute("aria-busy", "true");
  try {
    const me = await read(API + "me"), others = me.administers && await read(API + "registration").then((one) => company(one, me.program), () => alert(t.company.unread));
    host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title(me.program)))), ...[note, el("div", { class: "account-two" }, mine(me), side(me)), others].filter(Boolean));
  } catch (error) {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, error.status === 403 ? t.forbidden : t.unread), button(t.retry, () => load())));
  } finally { host.removeAttribute("aria-busy"); }
}

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
if (location.pathname === PAGE + "return") comingBack(); else load();
