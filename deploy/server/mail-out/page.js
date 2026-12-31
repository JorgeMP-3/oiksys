// The page where a person connects their mailbox, and whoever administers the ones of the company.
// What is pasted leaves the field before it is sent, and nothing of it stays in the browser. Of a provider with a page of its own, what is kept is a
// secret of this tab while its person is there, so that only it can end what it began.
import { ask } from "/_frame/v1/session.js";
import t from "./es.mjs";

const host = document.querySelector(".mail"), [, path] = location.pathname.split("/"), PAGE = `/${path}/_key/`, API = "/api" + PAGE, KEPT = `oiksys.sign-in.${path}`, AGENT = "/next/perfil/?ver=agente", READS = "mail.written-by@1";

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
/** Asks for a change and gives what there is after it, or why not: `{ code, … }`. */
async function change(url, method, body) {
  try {
    const { csrf_token: token } = await read("/auth/session");
    const response = await ask(url, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": token }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const said = await response.json();
    return response.ok ? { said } : { wrong: said.error ?? {} };
  } catch { return { wrong: {} }; }
}
const alert = (text, look = "is-warn") => el("p", { class: `ok-alert ${look}`, role: "status" }, el("span", {}, text));
const failed = (wrong, whom) => { const said = Object.hasOwn(t.errors, wrong.code ?? "") ? t.errors[wrong.code] : t.errors.other; return alert(typeof said === "string" ? said : said(whom, wrong), "is-bad"); };
/** A step, with the places that it names as links: they open apart, because its other steps are still to be read. */
const SITES = /(console\.cloud\.google\.com|entra\.microsoft\.com|myaccount\.google\.com\/apppasswords)/;
const linked = (text) => text.split(SITES).map((part) => (SITES.test(part) ? el("a", { href: "https://" + part, target: "_blank", rel: "noopener noreferrer" }, part) : part));
const button = (label, press, look = "") => el("button", { type: press ? "button" : "submit", class: "ok-btn " + look, onclick: press }, label);

/** What was chosen is not there any more, or not as it was read: nothing is chosen for them. */
const again = (wrong) => { if (wrong?.code === "choose_provider") for (const one of tried.values()) one.provider = ""; };
const hold = () => { for (const control of host.querySelectorAll("button, input")) control.disabled = true; };
/** Does something once, with every button waiting, and paints how it is left. `whom`: the provider that answers, by its name. `row`: the provider beside which it is said, and not above. `still`: what is said if what there was may still work outside. */
async function press(url, method, body, done, whom = t.mail, row = null, still = `${done} ${t.still}`) {
  hold();
  const { said, wrong } = await change(API + url, method, body);
  again(wrong);
  await load(wrong ? failed(wrong, whom) : said.still_works ? alert(still) : done && alert(done, "is-good"), row);
  return !wrong;
}
// What was being connected when it did not work: which provider and which address. Never the key.
const tried = new Map();

/** Leaves for the page of a provider: `use`, for what (`me`, `send` or `shared`); `id`, in which form of this page. */
async function leave(use, id, { provider, stamp, address, name }) {
  hold();
  const B64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const secret = B64(crypto.getRandomValues(new Uint8Array(32))), mark = B64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))));
  const { said, wrong } = await change(API + "sign-in", "POST", { use, provider, stamp, address, mark });
  again(wrong);
  if (wrong) return load(failed(wrong, name));
  sessionStorage.setItem(KEPT, JSON.stringify({ secret, use, id, provider, address, name }));
  location.assign(said.go);
}
/** What the provider sent back with the person. It leaves the address, and the history, before anything else. */
async function comingBack() {
  const given = new URLSearchParams(location.search);
  let kept = {};
  try { kept = JSON.parse(sessionStorage.getItem(KEPT)) ?? {}; } catch { /* the same as nothing */ }
  sessionStorage.removeItem(KEPT);
  history.replaceState(null, "", PAGE);
  const { secret, use, id, provider, address, name = t.mail } = kept;
  if (id && use !== "send") tried.set(id, { provider, address });
  if (given.has("error") || !given.get("code")) return load(alert(given.has("error") ? t.there.denied(name) : t.there.unfinished));
  host.querySelector(".ok-loading").textContent = t.there.finishing(name);
  const { said, wrong } = secret ? await change(API + "sign-in", "PUT", { code: given.get("code"), state: given.get("state") ?? "", secret }) : { wrong: { code: "sign_in_over" } };
  if (wrong) return load(failed(wrong, name));
  tried.delete(id);
  // If the provider wants to ask something before an agent reads, now is when its person is here.
  const first = use === "me" ? await read(API + "question").then(({ question }) => question, () => null) : null, done = use === "send" ? t.sending.ready : t.there.done;
  return load(alert(said.still_works ? `${done} ${t.still}` : done, said.still_works ? "is-warn" : "is-good"), null, first);
}
/** What a provider wants to ask its person before an agent reads this mailbox. `at`, where it is asked for; `first`, the one that has already been; `may`, whether there is an agent that is allowed to, or null if it is a mailbox of the company. */
function asking(at, name, first = null, may = null) {
  const box = el("div", { class: "mail-asks is-question", role: "group", "aria-label": t.there.asks(name) }), later = () => button(t.there.later, () => paint(null), "is-quiet");
  const answer = async (method, body) => {
    hold();
    const { said, wrong } = method === "GET" ? await read(API + at).then((all) => ({ said: all }), () => ({ wrong: {} })) : await change(API + at, method, body);
    if (wrong) return load(failed(wrong, name));
    if (!said.question) return load(alert(t.there.answered(may), "is-good"));
    for (const control of host.querySelectorAll("button, input")) control.disabled = false;
    paint(said.question);
    box.querySelector("button").focus();
  };
  const paint = (one) => box.replaceChildren(...one === null ? [el("h2", { class: "ok-h2" }, t.there.asks(name)), el("p", {}, t.there.waits), el("div", { class: "mail-do" }, button(t.there.see, () => answer("GET"), "is-primary"))]
    : !one.choices.length && !one.cut ? [el("h2", { class: "ok-h2" }, t.there.closed), el("p", {}, t.there.each(name)), el("div", { class: "mail-do" }, button(t.there.understood, () => paint(null), "is-quiet"))]
      // Its words are of the provider, as they came. A line that it wrote whole in bold is shown so, without the marks.
      : [el("h2", { class: "ok-h2" }, t.there.asks(name)), el("p", {}, `${t.there.by(name, one.more)} ${t.there.waits}`), one.cut && el("p", { class: "ok-alert is-warn" }, t.there.cut(name)),
        el("blockquote", { class: "mail-said" }, one.title && el("h3", { class: "ok-h3" }, one.title), one.text.split("\n").filter(Boolean).map((line) => { const bold = /^\*\*([^*]+)\*\*\s*$/.exec(line)?.[1]; return el("p", {}, bold ? el("b", {}, bold) : line); })),
        one.choices.length > 0 && el("p", {}, t.there.lasts(name, one.choices.map(({ label }) => label))), el("div", { class: "mail-do" }, one.choices.map((each, n) => button(each.label, () => answer("PUT", { question: one.id, choice: each.id }), n ? "" : "is-primary")), later())].filter(Boolean));
  paint(first);
  return box;
}
/**
 * Where the mail is, its address and its key. **Its person says where before there is a place for a key,** and reads to which servers it goes.
 * `providers`, the ones allowed; `chosen`, the one of now; `fixed`: which mailbox it is, when only its key changes; `steps`, how a key is made where this page does not know it.
 */
function connecting({ url, id, address, providers, chosen, fixed, label, steps, more, absent }) {
  const last = tried.get(id) ?? {}, rest = el("div", { class: "mail-rest" }), box = el("input", { class: "ok-input", id: id + "-address", type: "email", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 254, value: fixed ? address : last.address ?? address, readonly: fixed });
  const key = el("input", { class: "ok-input mail-key", id: id + "-key", type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", required: true, maxlength: 255, "aria-describedby": id + "-goes" });
  document.addEventListener("oiksys:session-ended", () => { key.value = ""; }, { once: true });
  let to = null;
  const choose = (one) => {
    to = one;
    // What was pasted for one provider is not for another.
    key.value = "";
    // One with a page of its own takes no key here.
    if (one.page) return rest.replaceChildren(el("p", { class: "mail-goes" }, t.there.goes(one.name, one.apart)), el("div", { class: "ok-field" }, el("label", { for: box.id }, label), box), el("div", { class: "mail-do" }, button(t.there.enter(one.name), null, "is-primary"), more));
    // Where it goes, before how it is made and before there is a place for it.
    rest.replaceChildren(el("p", { class: "mail-goes", id: id + "-goes" }, t.goes(one.servers)), el("h2", { class: "ok-h2" }, t.steps), el("ol", {}, (t.how[one.id] ?? steps).map((step) => el("li", {}, linked(step)))),
      el("div", { class: "ok-field" }, el("label", { for: box.id }, label), box), el("div", { class: "ok-field" }, el("label", { for: key.id }, t.key), key, one.limit === "oiksys" && el("p", { class: "ok-meta" }, t.limit)),
      el("div", { class: "mail-do" }, button(t.connect, null, "is-primary"), more));
  };
  const now = providers.find((one) => one.id === (last.provider ?? chosen)) ?? (providers.length === 1 ? providers[0] : null);
  if (now) choose(now); else if (more) rest.replaceChildren(el("div", { class: "mail-do" }, more));
  return el("form", { async onsubmit(event) {
    event.preventDefault();
    const body = { provider: to?.id, stamp: to?.stamp, address: box.value.trim(), key: key.value.trim() };
    key.value = "";
    if (to?.page) return leave(url === "me" ? "me" : "shared", id, { ...body, name: to.name });
    if (!to || !body.key) return;
    tried.set(id, { provider: body.provider, address: body.address });
    if (await press(url, "PUT", body, t.done, to.name)) tried.delete(id);
  } }, providers.length > 1 ? el("fieldset", { class: "mail-choice" }, el("legend", {}, t.which), providers.map((one) => el("label", {}, el("input", { type: "radio", name: id + "-provider", value: one.id, required: true, checked: one === now, onchange: () => choose(one) }), el("span", {}, one.name))))
    : el("p", { class: "mail-one" }, t.only, el("b", {}, providers[0].name)), absent && el("p", { class: "mail-absent" }, absent), rest);
}

function sending(state, { name: whom, page, apart }, address) {
  const s = t.sending, active = state === "connected", available = ["not_connected", "reconnect"].includes(state);
  return el("div", { class: "mail-send" }, el("h2", { class: "ok-h2" }, active ? s.connected : s.waiting),
    el("p", {}, active ? s.connectedNote : page && available ? t.there.send(whom, apart) : page && state === "unavailable" ? t.there.unsent(whom) : s[state] ?? s.unavailable),
    active ? button(s.disconnect, () => press("send", "DELETE", null, page && !apart ? t.there.off(whom) : s.gone), "is-quiet")
      : available && button(s.connect, () => (page ? leave("send", "send", { address, name: whom }) : press("send", "PUT", null, s.ready, whom))));
}

/** The answers that last and that the provider keeps: that they were given, and where they are taken back. */
const kept = (name, { days, at, answers }) => el("div", { class: "mail-kept" }, answers.map((one) => el("p", {}, t.there.saved(name, one.label, one.at))), el("p", { class: "ok-meta" }, t.there.savedUntil(name, days), el("a", { href: at, target: "_blank", rel: "noopener noreferrer" }, new URL(at).host)));
/** `may`: an agent of this person has already been allowed to read it. */
function mine(me, first, may) {
  const { name, page, asks, stopped } = me.provider ?? {};
  const form = (more) => (me.providers.length ? connecting({ url: "me", id: "mine", address: me.address ?? me.suggested ?? "", providers: me.providers, chosen: me.provider?.id, label: t.address, steps: me.steps, more, absent: me.administers ? t.absentYet : t.absent }) : el("div", {}, (me.administers || !me.lost) && el("p", {}, me.administers ? t.noProviderYet : t.noProvider), more));
  // What goes with it is read before the press that does it.
  const changing = () => el("p", { class: "ok-meta" }, t.another);
  const cut = () => {
    const ask = button(t.disconnect, () => { ask.replaceWith(box); box.focus(); }), box = el("div", { class: "mail-asks", role: "group", tabindex: "-1", "aria-label": t.disconnect }, el("p", {}, t.also), el("div", { class: "mail-do" },
      button(t.cut, () => press("me", "DELETE", null, page ? t.there.gone(name) : t.gone, name, null, page ? t.there.still(name) : undefined)), button(t.cancel, () => { box.replaceWith(ask); ask.focus(); }, "is-quiet")));
    return ask;
  };
  const lost = me.lost && [el("p", { class: "mail-state" }, el("b", {}, t.ended.said(me.lost.address, me.lost.at))), alert(`${t.ended.why[me.lost.why]?.(me.lost.provider ?? t.mail) ?? t.ended.other} ${t.ended.next(me.lost.offered)}`), el("p", {}, t.ended.gone)];
  if (me.state !== "connected") return el("section", {}, me.state === "reconnect" ? alert(t.lost) : lost || el("p", { class: "mail-state" }, el("b", {}, t.none)), !lost && el("p", {}, t.why), form(me.state === "reconnect" && cut()), me.state === "reconnect" && changing());
  const other = button((page ? t.there : t).change(me.providers.length > 1), () => { part.replaceChildren(form(button(t.cancel, () => { tried.delete("mine"); load(); }, "is-quiet")), changing()); (part.querySelector("input:checked") ?? part.querySelector("input, button"))?.focus(); });
  const part = el("section", {}, el("p", { class: "mail-state" }, el("b", {}, t.connected(me.address))), el("p", { class: "ok-meta" }, `${t.at(name)} ${(page ? t.there : t).until(me.until)}`),
    stopped && alert(t.there.stopped(name)), asks ? asking("question", name, first, may) : el("p", { class: "mail-ask" }, t.ask, el("b", {}, t.example)), !may && el("p", {}, t.allow), me.provider?.saved && kept(name, me.provider.saved), el("div", { class: "mail-do" }, !may && el("a", { class: asks ? "ok-btn" : "ok-btn is-primary", href: AGENT }, t.agent), other, cut()), sending(me.send, me.provider, me.address));
  return part;
}
const side = (me) => el("aside", { class: "mail-side" }, el("h2", { class: "ok-h2" }, t.reads.title), el("ul", {}, t.reads.lines(me.days).map((line) => el("li", {}, line))),
  me.shared.length > 0 && [el("h2", { class: "ok-h2" }, t.shared.title), el("ul", {}, me.shared.map((one) => el("li", {}, one.address + t.shared.state[one.state])))]);

/** Copies an address, and says it on the button. Where the browser does not let it, the address is there to be selected. */
function copying(text) {
  const c = t.there.company, one = button(c.copy, async () => { one.textContent = await navigator.clipboard.writeText(text).then(() => c.copied, () => c.copyFailed); });
  one.setAttribute("aria-live", "polite");
  return one;
}
/**
 * How the company is registered in a provider with a page of its own. Some have one registration to read and another to send (`apart`), and this is one of them, `what`: only with the first is there a place for the second.
 * The secret leaves the field before it is sent, and nobody sees it again.
 */
function registering({ id, name, registration: all, connected, wants = [], apart }, back, what = "read") {
  const c = t.there.company, sends = what === "send", known = sends ? all?.send : all, own = sends ? id + "-send" : id, label = { ...c.fields, ...c.of[id] };
  const text = (field, value) => el("input", { class: "ok-input", id: `${own}-${field}`, type: "text", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true, maxlength: 512, value });
  const secret = el("input", { class: "ok-input mail-key", id: own + "-secret", type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", required: true, maxlength: 512 });
  // The company there is said once, with the registration to read. The day is written again with each secret, because it is of that one.
  const boxes = { ...(wants.includes("tenant") && !sends ? { tenant: text("tenant", known?.tenant) } : {}), client: text("client", known?.client), secret, ...(wants.includes("until") ? { until: el("input", { class: "ok-input", id: own + "-until", type: "date", required: true }) } : {}) };
  document.addEventListener("oiksys:session-ended", () => { secret.value = ""; }, { once: true });
  const form = el("form", { onsubmit(event) {
    event.preventDefault();
    const body = { what, ...Object.fromEntries(Object.entries(boxes).map(([field, box]) => [field, box.value.trim()])) };
    secret.value = "";
    if (Object.values(body).every(Boolean)) press(`providers/${id}/registration`, "PUT", body, sends ? c.doneSend(name) : c.done(name), name, id);
  } }, el("ol", {}, (c.steps[own] ?? []).map((step, n, those) => el("li", {}, linked(step), n === those.length - 1 && [el("code", { class: "mail-back" }, back), copying(back)])), el("li", {}, c.lasts[own] ?? c.last)),
  el("div", { class: "mail-fields" }, Object.entries(boxes).map(([field, box]) => el("div", { class: "ok-field" }, el("label", { for: box.id }, label[field]), box)),
    known && connected > 0 && el("p", { class: "ok-meta" }, sends ? c.endsSend : c.ends(connected)), el("div", { class: "mail-do" }, button(c.save, null, "is-primary"))));
  const soon = known?.until && c.soon(name, known.until, sends), says = known ? [sends ? c.registeredSend(known.since) : c.registered(known.since), known.until && !soon && c.until(known.until)].filter(Boolean).join(" ") : sends ? c.missingSend(name) : c.missing(name);
  const part = el("div", { class: "mail-registration" }, known?.stopped ? alert(sends ? c.stoppedSend(name) : c.stopped(name), "is-bad") : el("p", {}, says), !known?.stopped && soon && alert(soon),
    el("details", { open: known ? known.stopped || Boolean(soon) : !sends }, el("summary", {}, known ? (sends ? c.changeSend : c.change) : sends ? c.howSend : c.how), form));
  return apart && !sends && all ? [part, ...registering({ id, name, registration: all, connected, wants, apart }, back, "send")] : [part];
}
/** Which providers the people can choose. Whoever administers reads their servers, and what ends with each one before taking it off. */
function allowing({ providers, return_address: back }, note, pressed) {
  const c = t.allowing;
  return el("section", { class: "mail-company" }, el("h2", { class: "ok-h2" }, c.title), el("p", {}, c.text), providers.map((one) => {
    // Its servers under its name, unless they are its name.
    const id = "provider-" + one.id, where = one.servers.join(" · "), box = el("input", { type: "checkbox", checked: one.allowed, "aria-labelledby": id, "aria-describedby": `${id}-needs ${id}-at` });
    const row = el("div", { class: "mail-provider" }, el("label", {}, box, el("span", {}, el("b", { id }, one.name), el("small", { id: id + "-needs" }, c.needs[one.id] ?? c.key), where !== one.name && el("small", { id: id + "-at" }, where))), one.connected > 0 && el("span", { class: "ok-meta" }, c.connected(one.connected)));
    if (note && pressed === one.id) row.append(note);
    if (one.page && one.allowed) row.append(...registering(one, back));
    const send = (yes) => press("providers/" + one.id, yes ? "PUT" : "DELETE", null, yes ? one.page && !one.registration ? null : c.on(one.name) : c.off(one.name), t.mail, one.id);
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
  const box = (one) => el("article", { class: "mail-box" }, el("h3", { class: "ok-h3" }, one.address), el("p", {}, c.state[one.state](one.until)), one.asks && asking(`shared/${one.id}/question`, providers.find(({ id }) => id === one.provider)?.name ?? t.mail),
    el("fieldset", { class: "mail-readers" }, el("legend", {}, c.readers), [...team, ...one.readers.filter((id) => !known.has(id)).map((id) => [id, c.someone])].map(([id, name]) =>
      el("label", {}, el("input", { type: "checkbox", checked: one.readers.includes(id), onchange: (event) => press(`shared/${one.id}/readers/${id}`, event.target.checked ? "PUT" : "DELETE") }), name))),
    one.state === "connected" ? null : providers.length > 0 && connecting({ url: "shared", id: "box-" + one.id, address: one.address, providers, chosen: one.provider, fixed: true, label: c.address, steps }),
    el("div", { class: "mail-do" }, button(c.remove, () => press("shared/" + one.id, "DELETE", null, t.gone), "is-quiet")));
  const add = providers.length > 0 && el("details", { class: "mail-add", open: tried.has("new") }, el("summary", {}, c.add), connecting({ url: "shared", id: "new", address: "", providers, label: c.address, steps }));
  return el("section", { class: "mail-company" }, el("h2", { class: "ok-h2" }, c.title), el("p", {}, c.text), mailboxes.map(box), add,
    left.length > 0 && [el("h3", { class: "ok-h3" }, c.left), el("p", {}, c.leftText), // Several of one address in one mail are one thing to look at there: the last one.
      el("ul", { class: "mail-left" }, [...new Map(left.map((one) => [JSON.stringify([one.address, one.provider]), one])).values()].map((one) => el("li", {}, el("span", {}, c.line(one.address, one.at, one.provider)),
        el("button", { type: "button", class: "ok-btn", "aria-label": `${c.settle}: ${one.address}`, onclick: () => press("shared/left/" + one.id, "DELETE", null, c.settled) }, c.settle))))]);
}

/** Reads and paints everything. `note`: what has just happened, said above or, with `row`, beside that provider. `first`: what the provider of their mailbox has just asked. */
async function load(note, row = null, first = null) {
  host.setAttribute("aria-busy", "true");
  try {
    const me = await read(API + "me");
    // If that cannot be read, the page says how it is allowed.
    const may = me.state === "connected" && await read("/api/bff/v1/agents").then(({ agents }) => agents.some((one) => one.ended_at === null && one.reads?.some(({ id, allowed, disabled }) => id === READS && allowed && !disabled)), () => false);
    const others = me.administers && await Promise.all([read(API + "shared"), read("/api/admin/people"), read(API + "providers")]).then(([list, { users }, all]) => [allowing(all, note, row), company(list, users, me)], () => [row && note, alert(t.company.unread)].filter(Boolean));
    host.replaceChildren(el("div", { class: "ok-ph" }, el("div", { class: "ok-ph-main" }, el("h1", { class: "ok-h1" }, t.title))), ...[row === null && note, me.taken && alert(t.taken(me.taken)), el("div", { class: "mail-two" }, mine(me, first, may), side(me)), others && el("div", { class: "mail-admin" }, others)].filter(Boolean));
    // Whoever goes on with the keyboard is where they were.
    if (row !== null) host.querySelector(`[aria-labelledby="provider-${CSS.escape(row)}"]`)?.focus();
  } catch (error) {
    host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", {}, error.status === 403 ? t.forbidden : t.unread), button(t.retry, () => load())));
  } finally { host.removeAttribute("aria-busy"); }
}

host.append(el("p", { class: "ok-loading", role: "status" }, t.loading));
// Somebody left for the page of a provider in this tab and is here without having come back by its address: their session ended meanwhile, or they left it there.
if (location.pathname === PAGE + "return" || sessionStorage.getItem(KEPT)) comingBack(); else load();
