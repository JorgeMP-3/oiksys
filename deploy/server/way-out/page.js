// The page of the key: a person connects their own account of the outside program, and whoever administers says who is who.
// What is pasted leaves the field before it is sent, and nothing of it stays in the browser.
import { ask } from "/_frame/v1/session.js";
import t from "./es.mjs";

const host = document.querySelector(".way"), [, path] = location.pathname.split("/"), API = `/api/${path}/_key/`;

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value != null && value !== false) node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.filter((child) => child != null));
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
const alert = (text, look = "is-warn", ...more) => el("p", { class: `ok-alert ${look}`, role: "status" }, el("span", {}, text, ...more));
const there = (me, look) => el("a", { class: look, href: me.create, target: "_blank", rel: "noopener noreferrer" }, t.open(me.program));
const failed = (me, code) => alert((Object.hasOwn(t.errors, code) ? t.errors[code] : t.errors.other)(me.program), "is-bad");
/** Does something once, with its button waiting, and paints how everything is left. */
async function press(form, work, note) {
  const buttons = [...form.querySelectorAll("button")];
  for (const button of buttons) button.disabled = true;
  const { code } = await work();
  await load((me) => (code ? failed(me, code) : note ? alert(note, "is-good") : null));
}

function connecting(me) {
  const input = el("input", { class: "ok-input way-key", id: "way-key", type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", required: true });
  document.addEventListener("oiksys:session-ended", () => { input.value = ""; }, { once: true });
  return [el("ol", {}, ...me.steps.map((step) => el("li", {}, step))), there(me, "ok-btn"),
    el("form", { onsubmit(event) {
      event.preventDefault();
      const key = input.value.trim();
      input.value = "";
      if (key) press(event.currentTarget, () => change(API + "me", "PUT", { key }), t.done);
    } }, el("div", { class: "ok-field" }, el("label", { for: "way-key" }, t.field), input), el("div", { class: "way-do" }, el("button", { class: "ok-btn is-primary" }, t.connect)))];
}
function mine(me) {
  const lost = el("p", {}, me.state === "ended" ? t.ended(me.program) : t.noName.text(me.program), me.administers ? " " + t.noName.own : null);
  if (["not_named", "ended"].includes(me.state)) return el("section", { class: "ok-card" }, lost);
  const connected = me.state === "connected", cut = me.state === "named" ? null : el("button", { type: "button", class: "ok-btn", onclick: (event) => press(event.currentTarget.closest("div"), () => change(API + "me", "DELETE"), t.gone) }, t.disconnect);
  return el("section", { class: "ok-card" }, el("p", {}, t.account(me.program, me.named)), connected ? el("p", {}, t.connected(me.since, me.until)) : null, me.state === "refused" ? alert(t.refused(me.program)) : null,
    ...(connected ? [] : connecting(me)), el("p", { class: "ok-meta" }, t.about(me.program)),
    connected ? el("div", { class: "way-do" }, el("a", { class: "ok-btn is-primary", href: `/${path}/` }, t.go),
      el("button", { type: "button", class: "ok-btn", onclick(event) { const card = event.currentTarget.closest("section"); card.replaceChildren(el("p", {}, t.account(me.program, me.named)), ...connecting(me)); card.querySelector("a").focus(); } }, t.change), cut) : cut ? el("div", { class: "way-do" }, cut) : null);
}
function team(me, { people, pending }, users) {
  const names = new Map(users.map((one) => [one.id, one.display_name])), known = new Map(people.map((one) => [one.user_id, one])), nameOf = (id) => names.get(id) ?? t.team.someone;
  // Whoever has a name here and is no longer in the team stays, so that it can be cut.
  const everybody = [...users.filter((one) => !one.is_guest).map((one) => one.id), ...people.filter((one) => one.state !== "ended" && !users.some((user) => user.id === one.user_id && !user.is_guest)).map((one) => one.user_id)];
  const row = (id) => {
    const one = known.get(id), state = one?.state ?? "not_named", alive = one && state !== "ended", field = "way-" + id;
    const input = el("input", { class: "ok-input", id: field, type: "email", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 254, value: alive ? one.account : "", "aria-label": t.team.field(nameOf(id)) });
    return el("li", {}, el("b", {}, nameOf(id)), el("small", {}, t.team.states[state]), el("form", { onsubmit(event) { event.preventDefault(); press(event.currentTarget, () => change(API + "people/" + id, "PUT", { account: input.value.trim() })); } },
      input, el("button", { class: "ok-btn" }, t.team.save), alive ? el("button", { type: "button", class: "ok-btn is-quiet", onclick: (event) => press(event.currentTarget.form, () => change(API + "people/" + id, "DELETE")) }, t.team.cut) : null));
  };
  return [el("section", { class: "ok-section" }, el("h2", { class: "ok-h2" }, t.team.title(me.program)), el("p", {}, t.team.text(me.program)), el("ul", { class: "way-people" }, ...everybody.map(row))),
    pending.length ? el("section", { class: "ok-section" }, el("h2", { class: "ok-h2" }, t.team.left(me.program)), el("p", {}, t.team.leftText), el("ul", {}, ...pending.map((one) => el("li", {}, one.reason === "account_changed"
      ? alert(t.team.changed(me.program, nameOf(one.user_id), one.account, one.at))
      : t.team.line(nameOf(one.user_id), one.account, one.at))))) : null];
}

async function company(me, note) {
  const c = t.company, tie = me.tie;

  const button = (label, run, primary = false) => el("button", { class: primary ? "ok-btn is-primary" : "ok-btn", type: "button", onclick: run }, label);
  const field = (label, input) => el("label", { class: "ok-field" }, label, input);
  const section = (title, ...children) => el("section", { class: "ok-card" }, el("h2", { class: "ok-h2" }, title), ...children);
  async function send(what, method, data, message) {
    for (const control of host.querySelectorAll("button")) control.disabled = true;
    if (what === "read") now.textContent = c.busy;
    const { code } = await change(API + what, method, data);
    await load(() => code ? alert(c.errors[code] ?? t.errors.other(me.program), "is-bad") : message ? alert(message, "is-good") : null);
  }
  const now = button(c.now, () => send("read", "POST"), true);
  const { clients } = me.clients?.length ? await read("/api/bff/v1/my-clients").catch(() => ({ clients: [] })) : { clients: [] };
  const names = new Map(clients.filter(one => me.clients.includes(one.id)).map(({ id, name }) => [id, name]));
  const choose = (label, options) => el("select", { class: "ok-input", required: true },
    el("option", { value: "" }, label), ...options.map(([id, name]) => el("option", { value: id }, name)));
  if (me.restricted) {
    const remove = button(c.untie, () => { if (confirm(c.confirm)) send("tie", "DELETE", { previous: me.retire }, c.removed); });
    const client = choose(c.choose, [...names]);
    const transfer = el("form", { onsubmit(event) {
      event.preventDefault();
      send("tie", "PUT", { previous: me.retire, client: client.value, reason: "transfer" }, c.done);
    } }, field(c.client, client), el("button", { class: "ok-btn is-primary" }, c.transfer));
    host.replaceChildren(section(c.title, note(me), alert(me.retire ? c.archived : c.restricted),
      ...(me.retire ? [names.size ? transfer : null, remove] : []), el("a", { class: "ok-btn", href: "/" + path + "/" }, t.go)));
    return;
  }
  now.disabled = !tie || !me.until || me.busy;
  const result = (kind, run) => run && alert(c.result(kind, run.at, c.states[run.state]),
    run.state === "read" ? "is-good" : ["failed", "cut", "portal", "delivery", "key_refused"].includes(run.state) ? "is-bad" : "is-warn");
  const readings = el("section", { class: "ok-card" },
    tie && el("h2", { class: "ok-h2" }, c.tied(tie.account, names.get(tie.client) ?? tie.client)),
    el("p", {}, c.latest(tie?.succeeded)), result(c.night, me.night), result(c.manual, me.manual),
    el("div", { class: "way-do" }, now, me.busy ? button(c.refresh, () => load()) : null,
      el("a", { class: "ok-btn", href: "/" + path + "/" }, t.go)));

  const account = el("input", { class: "ok-input", inputmode: "numeric", pattern: "[1-9][0-9]{0,24}", required: true });
  const client = choose(c.choose, [...names].filter(([id]) => id !== tie?.client));
  const reason = choose(c.chooseReason, [["transfer", c.transfer], ["correction", c.correction]]);
  const assign = el("form", { onsubmit(event) {
    event.preventDefault();
    send("tie", "PUT", { network: me.network, account: tie?.account ?? account.value, client: client.value,
      previous: tie?.id ?? null, reason: reason.value }, c.done);
  } }, tie ? null : field(c.number, account), field(c.client, client), tie && field(c.reason, reason),
  tie && el("p", { class: "ok-meta" }, c.terms), el("button", { class: "ok-btn" }, tie ? c.assign : c.save));
  const assignment = section(c.account, assign, tie && el("div", { class: "way-do" },
    button(c.untie, () => { if (confirm(c.confirm)) send("tie", "DELETE", { previous: tie.id }, c.removed); })));

  const key = el("input", { class: "ok-input way-key", type: "text", required: true, autocomplete: "off", spellcheck: "false",
    autocapitalize: "none", autocorrect: "off", maxlength: 255 });
  document.addEventListener("oiksys:session-ended", () => { key.value = ""; }, { once: true });
  const connection = section(c.key, el("p", {}, me.until ? c.expires(me.until) : tie ? c.needed : c.missing),
    el("p", { class: "ok-meta" }, c.keyNote),
    tie && el("form", { onsubmit(event) {
      event.preventDefault();
      const value = key.value.trim();
      key.value = "";
      if (value) send("me", "PUT", { key: value }, c.pasted);
    } }, field(t.field, key), el("button", { class: "ok-btn" }, me.until ? c.replace : t.connect)),
    me.until && el("div", { class: "way-do" }, button(t.disconnect, () => send("me", "DELETE", null, t.gone))),
    ...me.pending.map(({ at }) => alert(c.pending(at))));
  host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, c.title),
    el("p", { class: "ok-meta" }, c.intro))), ...[note(me), readings, ...(tie ? [connection, assignment] : [assignment, connection])].filter(Boolean));
}

/** Reads and paints everything. `note`: what has just happened, said above. */
async function load(note = () => null) {
  host.setAttribute("aria-busy", "true");
  try {
    const me = await read(API + "me");
    if (me.company) return await company(me, note);
    const others = me.administers ? await Promise.all([read(API + "people"), read("/api/admin/people")]).then(([list, { users }]) => team(me, list, users), () => [alert(t.team.unread)]) : [];
    const above = [note(me), ...me.pending.map((one) => one.reason === "account_changed" ? alert(t.changed(me.program, one.at)) : alert(t.pending(me.program, one.at) + " ", "is-warn", there(me, "ok-link")))];
    host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title(me.program)))), ...above.filter(Boolean), mine(me), ...others.filter(Boolean));
  } catch (error) {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, error.status === 403 ? t.company.errors.forbidden : t.unread), el("button", { type: "button", class: "ok-btn", onclick: () => load() }, t.retry)));
  } finally { host.removeAttribute("aria-busy"); }
}

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
load();
