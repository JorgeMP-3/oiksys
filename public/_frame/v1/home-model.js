// OikSys frame v1 · Inicio: what each source answers, turned into rows of one shape. No DOM and no React here
// (tests/home-model.test.mjs runs it in Node). A row says what it is (`kind`), when it is for, and which actions it
// admits; what an action does is in work-actions.js, and how a row is drawn, in home-view.js.
//
// Four kinds of row, because they end in different ways (docs/interface-plan.md, section 3):
//   work      a task with an owner; «Hecho» ends it for everybody
//   decision  something that waits for this person; it has its own verb
//   signal    something is going wrong; the row goes when its cause ends, so it only opens
//   notice    somebody said something; «Visto» takes it off this person's list and nobody else's
import { displayDate } from "../../display-dates.js";
import { planeLink, urgencyOf, URGENCY } from "./work-model.js";
import T from "./es-work.js";

const t = T.home;
// By how urgent each one is, and last what waits for another person.
export const GROUPS = [...URGENCY, "others"];
export const VIEWS = ["mine", "arrived", "later"];
// Each view in the address: none is «Te toca».
const VIEW_IN_ADDRESS = { mine: "", arrived: "llegado", later: "tarde" };

const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : "");
const list = (value) => (Array.isArray(value) ? value : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// Whether that day exists, without writing it: there can be thousands of rows, and a formatter for each one is what takes long.
const exists = (value) => { const at = Date.parse(value + "T12:00:00Z"); return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value; };
const day = (value) => (typeof value === "string" && DAY.test(value) && exists(value) ? value : null);
const instant = (value) => (typeof value === "string" && !DAY.test(value) && displayDate(value) ? value : null);
const clientOf = (value) => (text(value?.name) ? { id: text(value.id) || null, name: text(value.name) } : null);
const peopleOf = (value) => list(value).map((person) => ({ id: text(person?.id) || null, name: text(person?.display_name ?? person?.name) })).filter((person) => person.name);
// What the server says this person may do with it now (oiksys-work.v1): nothing, if it does not say.
const canOf = (item) => new Set(list(item?.can).filter((one) => typeof one === "string"));
const invalid = (source) => { throw Object.assign(new Error(`${source}_invalid`), { status: 502 }); };

/** What the address says: the view and the open row. Anything it does not know is «Te toca» with nothing open. */
export function placeOf(search) {
  const params = new URLSearchParams(search), asked = params.get("ver") ?? "";
  return { view: VIEWS.find((view) => VIEW_IN_ADDRESS[view] === asked) ?? "mine", open: params.get("abre") || null, form: params.get("nuevo") === "1" };
}
/** The query string of a place, with the rest of the address as it was (the choices of the proposal live there). */
export function addressOf(search, { view, open = null, form = false }) {
  const params = new URLSearchParams(search);
  for (const [name, value] of [["ver", VIEW_IN_ADDRESS[view]], ["abre", open], ["nuevo", form ? "1" : ""]]) value ? params.set(name, value) : params.delete(name);
  const query = params.toString();
  return query ? "?" + query : "";
}

const base = { client: null, context: "", due: null, at: null, href: null, out: false, body: "", facts: [], people: [], revision: null, actions: [], unread: false };
const row = (source, id, kind, own) => ({ ...base, key: `${source}:${id}`, source, id, kind, ...own });
// What a source sends without an identifier can only be opened. Its key is made of what does not change between two reads.
const nameless = (...parts) => "?" + parts.filter(Boolean).join("|");

/** «Te toca» from GET /api/sections/plan (nexo-plan.v1): the person's tasks. The rest of that answer has its own source. */
export function taskRows(value, { link }) {
  if (value?.schema_version !== "nexo-plan.v1" || !Array.isArray(value.items) || value.state === "unavailable") invalid("plan");
  return value.items.filter((item) => item?.source?.section === "hoy" && text(item.title)).map((item) => {
    // A button needs three things: whose row it is, which version was seen and that this person may. Without them it only opens.
    const can = canOf(item), own = Boolean(text(item.id)), versioned = own && item.revision != null, client = clientOf(item.client), people = peopleOf(item.assignees);
    return row("tasks", text(item.id) || nameless(item.href, item.title), "work", { title: text(item.title), client, context: client?.name ?? "", due: day(item.date), body: text(item.reason), people, revision: item.revision ?? null,
      href: link(item.href), out: true, actions: [...(versioned && can.has("done") ? ["done"] : []), ...(own ? ["later"] : []), ...(versioned && can.has("assign") ? ["assign"] : []), "openPlane"] });
  });
}

/**
 * Which version of a piece is the one read, and what there is to know before deciding on it, as the server says it: what
 * the client asked for and nobody has answered, whenever it arrived, and what came after that version. A message that is
 * not said to be answered is not.
 */
export const versionOf = (item) => ({ version: Number.isInteger(item.version?.n) ? { n: item.version.n, at: item.version.at ?? null } : null,
  news: (Array.isArray(item.news) ? item.news : []).filter((one) => ["message", "change"].includes(one?.kind) && one.at).map((one) => ({ kind: one.kind, by: text(one.by?.display_name ?? one.from), text: text(one.text), at: one.at, open: one.kind === "message" && one.answered !== true })) });
/** Which piece an address or a row is about: what is reviewed or, before there is something to review, the work itself. */
export const pieceKeyOf = (item) => item.approval?.execution_id ?? [item.work_item?.id ?? text(item.work_item?.name), item.what].filter(Boolean).join(".");
/**
 * The pieces this person is making that cannot wait: late, for today, or sent back with changes. The rest is in Piezas.
 * @param {object} value  GET /api/sections/studio?mine=1
 * @param {{ page: string, now?: Date }} o  page: the address of Piezas
 */
export function ownPieceRows(value, { page, now = new Date() }) {
  if (!["nexo-estudio.v1", "nexo-estudio.v2"].includes(value?.schema_version)) invalid("studio");
  const items = Array.isArray(value.pending) ? value.pending : value.pending?.items, reviews = Array.isArray(value.to_review) ? value.to_review : value.to_review?.items ?? [];
  if (!Array.isArray(items)) invalid("studio");
  const today = localDay(now), waiting = new Set(reviews.map((item) => item?.work_item?.id));
  return items.filter((item) => text(item?.work_item?.name) && !waiting.has(item.work_item.id) && (item.changes || (day(item.due_date) && day(item.due_date) <= today))).map((item) => {
    const name = text(item.work_item.name), client = clientOf(item.client ?? item.project), key = pieceKeyOf(item), asked = item.changes ? { by: text(item.changes.by?.display_name), text: text(item.changes.text) } : null;
    return row("pieces", key, "work", { title: name, name, client, context: [asked && t.askedBack, client?.name].filter(Boolean).join(" · "), due: day(item.due_date), body: asked ? [asked.by, asked.text].filter(Boolean).join(": ") : "", waits: Boolean(asked), people: peopleOf(item.assignees),
      format: text(item.format), preview: item.preview ?? null, ...versionOf(item), plane: item.work_item.href ?? null, href: `${page}?abre=${encodeURIComponent(key)}`, actions: ["open"] });
  });
}
/**
 * The pieces that wait for a review, from GET /api/sections/studio (`to_review`), for whoever approves
 * (`capabilities.format_approvals`): for the rest it is not a decision of theirs. Only a format with the data of its
 * approval can be decided here; any other piece opens where it lives.
 */
export function pieceRows(value, { link, approves = false }) {
  if (!["nexo-estudio.v1", "nexo-estudio.v2"].includes(value?.schema_version)) invalid("studio");
  const items = Array.isArray(value.to_review) ? value.to_review : value.to_review?.items;
  if (!Array.isArray(items)) invalid("studio");
  return (approves ? items : []).filter((item) => text(item?.work_item?.name)).map((item) => {
    const name = text(item.work_item.name), client = clientOf(item.client ?? item.project), can = canOf(item), blocked = text(item.blocked), decides = Boolean(item.approval?.execution_id) && !blocked && can.has("approve");
    const id = text(item.approval?.execution_id) || nameless(item.work_item.href, name);
    return row("pieces", id, "decision", { title: name, client, context: [client?.name, blocked === "author" ? t.byYou : text(item.author?.display_name)].filter(Boolean).join(" · "), due: day(item.due_date), body: text(item.note), waits: true, name, format: text(item.format),
      author: text(item.author?.display_name), since: item.since ?? null, ...versionOf(item), preview: item.preview ?? null, approval: item.approval ?? null, blocked: item.approval?.execution_id || blocked === "author" ? blocked || null : null, href: link(item.work_item.href), out: true,
      actions: [...(decides ? ["review", "approve"] : []), ...(decides && can.has("changes") ? ["changes"] : []), ...(item.approval?.execution_id ? ["later"] : []), "openPlane"] });
  });
}

/** What this person has finished: GET /api/work/v1/done. */
export function doneRows(value) {
  if (value?.schema_version !== "oiksys-work.v1" || !Array.isArray(value.items)) invalid("done");
  return value.items.filter((item) => ["tasks", "todos"].includes(item?.source) && text(item.id) && text(item.title)).map((item) => ({ key: item.source + ":" + item.id, source: item.source, id: item.id, title: text(item.title), context: clientOf(item.client)?.name ?? "", at: instant(item.done_at), revision: item.revision ?? null, reopens: item.revision != null && canOf(item).has("done") }));
}

/** What somebody decided about something that no longer waits: GET /api/work/v1/outcome. Null when it does not say it whole. */
export function outcomeOf(value) {
  const one = value?.schema_version === "oiksys-work.v1" ? value.outcome : null;
  return ["approve", "changes", "done", "classify"].includes(one?.action) && text(one.title) ? { action: one.action, title: text(one.title), by: text(one.by?.name) ?? "", by_id: one.by?.id ?? null, at: instant(one.at) } : null;
}

/** Conversations of GET /api/reception/v1/summary: without a client, somebody has to say whose they are; with one, they have arrived. */
export function receptionRows(value) {
  if (value?.schema_version !== "oiksys.reception.summary.v1" || !Array.isArray(value.items)) invalid("reception");
  return Object.assign(value.items.filter((item) => text(item?.id)).map((item) => {
    const channel = t.channels[item.channel] ?? t.sources.reception, can = canOf(item), client = item.unassigned ? null : clientOf(item.client) ?? clientOf({ name: item.client_name });
    const own = { title: text(item.title) || channel, client, body: text(item.text), at: instant(item.last_message_at), channel, sender: text(item.sender_display), answered: item.answered ?? null, href: null };
    return client ? row("reception", item.id, "notice", { ...own, context: `${client.name} · ${channel}`, unread: true, actions: [...(can.has("seen") ? ["seen"] : []), "later"] })
      : row("reception", item.id, "decision", { ...own, context: [t.noClient, own.sender].filter(Boolean).join(" · "), waits: true, actions: [...(can.has("classify") ? ["classify"] : []), "later"] });
  }), { next: text(value.next_cursor) || null });
}

/**
 * The same conversations where Recepción is not installed, from the intake of Plane: GET /api/sections/inbox
 * (nexo-recepcion.v1). OikSys cannot classify them there, so each one opens where it can be done.
 */
export function inboxRows(value, { link }) {
  if (value?.schema_version !== "nexo-recepcion.v1" || !Array.isArray(value.items)) invalid("inbox");
  return Object.assign(value.items.map((item) => {
    const channel = t.channels[item?.channel] ?? t.sources.reception, place = item?.unassigned === false ? clientOf(item.project) : null, sender = text(item?.sender), href = link(item?.href);
    return row("reception", nameless(text(item?.id) || href, text(item?.received_at)), "decision", { title: text(item?.title) || channel, client: place && { id: null, name: place.name }, context: [place?.name ?? t.noClient, sender].filter(Boolean).join(" · "), body: text(item?.summary),
      at: instant(item?.last_message_at) ?? instant(item?.received_at), channel, sender, waits: true, href, out: true, actions: ["openPlane"] });
  }), { next: text(value.next_cursor?.items) || null });
}
/**
 * Recepción first. When its first page says that it is not there (403 or 404), Plane, that checks its own permission; the
 * next pages are of whoever gave the first one, and a failure is said, and not covered with the other.
 */
export function incomingReader({ read, link }) {
  let plane = false;
  return async (from) => {
    if (!from) try { const rows = receptionRows(await read("/api/reception/v1/summary")); plane = false; return rows; } catch (error) { if (![403, 404].includes(error?.status)) throw error; plane = true; }
    return plane ? inboxRows(await read("/api/sections/inbox" + (from ? "?cursor_items=" + encodeURIComponent(from) : "")), { link }) : receptionRows(await read("/api/reception/v1/summary?cursor=" + encodeURIComponent(from)));
  };
}

// The adverts that go badly are one row without an identifier. This one changes when one more does, so what was put off is
// never the news of today.
const signOf = (names) => "alerts-" + [...names.sort().join("|")].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7).toString(36);
/**
 * What asks for a look, from GET /api/sections/paid: offers that ended with ads running, ads that go badly and pieces that
 * can already be published. Nobody marks a signal: it goes when its cause ends, or it can wait. Like a decision, it is for today.
 */
export function signalRows(value, { results, pieces }) {
  if (value?.schema_version !== "nexo-paid.v1") invalid("paid");
  const offers = list(value.offer_alerts?.items).filter((item) => text(item?.work_item?.name) && item.active_ads > 0).map((item) => {
    const client = clientOf(item.client ?? item.project), name = text(item.work_item.name);
    return row("offers", text(item.work_item.id) || name, "signal", { waits: true, title: item.state === "vencida" ? t.expired(name) : t.undatedOffer(name), client, context: [client?.name, t.running(item.active_ads)].filter(Boolean).join(" · "),
      ads: list(item.ads).map((ad) => ({ name: text(ad?.name) })).filter((ad) => ad.name), since: instant(item.since) ?? day(item.since), people: peopleOf(item.assignees), href: results, actions: ["see", ...(text(item.work_item.id) ? ["later"] : [])] });
  });
  const alerts = list(value.alerts?.items).filter((item) => text(item?.ad?.name));
  const clients = [...new Map(alerts.map((item) => clientOf(item.client)).filter(Boolean).map((one) => [one.id ?? one.name, one])).values()];
  const ads = alerts.length ? [row("ads", signOf(alerts.map((item) => item.ad.name)), "signal", { waits: true, title: t.ads(alerts.length), client: clients.length === 1 ? clients[0] : null, context: clients.map((one) => one.name).join(" · "),
    ads: alerts.map((item) => ({ name: text(item.ad.name), about: text(item.value), client: clientOf(item.client), since: instant(item.since) ?? day(item.since) })), href: results, actions: ["see", "later"] })] : [];
  const ready = list(value.ready_to_publish?.items).filter((item) => text(item?.work_item?.name)).map((item) => ({ name: text(item.work_item.name), client: clientOf(item.client ?? item.project) }));
  return [...offers, ...ads, ...(ready.length ? [row("ready", "pieces", "signal", { waits: true, title: t.ready(ready.length), context: [...new Set(ready.map((one) => one.client?.name).filter(Boolean))].join(" · ") || t.readyAbout, ads: ready, href: pieces, actions: ["see"] })] : [])];
}

/** What the applications say about the person's clients, from GET /api/inicio/avisos: seven days, one line per client and matter. It has no identifier, so it only opens. */
export function clientRows(value) {
  if (value?.schema_version !== "oiksys.bff.avisos.v1" || !Array.isArray(value.avisos)) invalid("clients");
  return value.avisos.filter((item) => text(item?.titulo) && /^\/[a-z]/.test(item.enlace ?? "")).map((item) => {
    const client = clientOf({ id: item.cliente?.id, name: item.cliente?.nombre });
    return row("clients", nameless(item.app, item.tipo, client?.id), "notice", { title: text(item.titulo) + (item.cuantos > 1 ? ` (${item.cuantos})` : ""), client, context: client?.name ?? "", at: instant(item.ultimo_en), unread: true, href: item.enlace, actions: ["open"] });
  });
}

/** The notifications of Plane, from GET /api/sections/notifications. The ones already read are kept apart (listsOf). */
export function notificationRows(value, { link }) {
  if (value?.schema_version !== "nexo-notificaciones.v1" || !Array.isArray(value.items)) invalid("notifications");
  return Object.assign(value.items.filter((item) => text(item?.work_item?.name)).map((item) => {
    const who = text(item.actor?.display_name) || t.someone, client = clientOf(item.client ?? item.project), own = Boolean(text(item.id)), can = canOf(item);
    return row("notifications", text(item.id) || nameless(item.created_at, item.work_item.href, item.kind), "notice", { title: `${who} ${t.changes[item.kind] ?? t.changes.other} ${text(item.work_item.name)}${item.kind === "state" && text(item.value) ? t.toState(text(item.value)) : ""}`,
      client, context: client?.name ?? "", at: instant(item.created_at), body: text(item.text), unread: !item.read, href: link(item.work_item.href), out: true, actions: [...(own && !item.read && can.has("seen") ? ["seen"] : []), ...(own && !item.read ? ["later"] : []), "openPlane"] });
  }), { all: link(value.href) });
}

/** The notices of the agents: the list /agent-notices.js has already checked. */
export function agentRows(notices) {
  return list(notices).map((item) => row("agents", item.id, "notice", { title: item.title, context: item.agent_name, body: item.body, at: instant(item.created_at), unread: !item.read, href: item.link,
    actions: [...(item.read ? [] : ["seen", "later"]), ...(item.link ? ["open"] : [])] }));
}

/** The to-do list of OikSys, for a company without a task manager: GET /api/work/v1/todos (oiksys-work.v1). */
export function todoRows(value) {
  if (value?.schema_version !== "oiksys-work.v1" || !Array.isArray(value.items)) invalid("todos");
  return value.items.filter((item) => !item?.done).map(todoOf).filter(Boolean);
}
function todoOf(item) {
  if (!text(item?.id) || !text(item.title)) return null;
  const client = clientOf(item.client), can = item.revision == null ? new Set() : canOf(item);
  return row("todos", item.id, "work", { title: text(item.title), client, context: client?.name ?? "", due: day(item.due), body: text(item.note), people: peopleOf(item.assignee ? [item.assignee] : []), revision: item.revision ?? null, actions: [...(can.has("done") ? ["done"] : []), "later", ...(can.has("assign") ? ["assign"] : []), ...["edit", "delete"].filter((one) => can.has(one))] });
}
/** A to-do where it goes, by who has it: what another person has waits for them, says who, and cannot be put off by this one. */
export function placed(todo, me) {
  const [who] = todo.people, sent = Boolean(who) && who.id !== me, rest = todo.actions.filter((one) => one !== "later");
  return { ...todo, sent, context: [todo.client?.name, sent && t.has(who.name)].filter(Boolean).join(" · "), actions: sent ? rest : [...rest, "later"] };
}
/** What this person has given to others and is still to be done: GET /api/work/v1/todos?sent=1. */
export const sentRows = (value, me) => todoRows(value).filter((one) => one.people.length).map((one) => placed(one, me));
/** Who gave this person a to-do, and who finished one of theirs: `notices` of GET /api/work/v1/todos. `about` is that to-do. */
export function todoNoticeRows(value) {
  return list(value?.notices).filter((item) => text(item?.id) && Object.hasOwn(t.told, item.kind) && todoOf(item.item)).map((item) => {
    const about = todoOf(item.item), can = canOf(item);
    return row("todo-notices", item.id, "notice", { title: t.told[item.kind](text(item.from?.name) || t.someone, about.title), client: about.client, context: about.context, at: instant(item.at), body: about.body, unread: item.seen !== true, about: { ...about, done: item.kind === "completed" },
      actions: !item.seen && can.has("seen") ? ["seen"] : [] });
  });
}

const LONG = { title: 200, context: 120, client: 200, text: 2000, label: 60, past: 200 };
const cut = (value, most) => { const whole = text(value); return whole.length > most ? Array.from(whole).slice(0, most - 1).join("").trimEnd() + "…" : whole; };
const kindOf = (value) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value === "string" ? "blank" : typeof value);
/** Why an item cannot be a row, for whoever programs the application: which field and what it is, and never what it says. */
function faultOf(item, seen) {
  if (item === null || typeof item !== "object" || Array.isArray(item)) return ` is ${kindOf(item)}`;
  if (!text(item.id)) return `.id is ${kindOf(item.id)}`;
  // Half of a character cannot go in an address.
  if (item.id.isWellFormed?.() === false) return ".id is not well-formed text";
  if (seen.has(item.id)) return ".id is repeated";
  return text(item.title) ? null : `.title is ${kindOf(item.title)}`;
}
/** Whose a row is. Its `id` is enough: Clientes knows the name. `null`: of nobody, as the application says. */
const ownerOf = (value) => (text(value?.id) || text(value?.name) ? { id: text(value.id) || null, name: cut(value.name, LONG.client) } : null);
/** Why it cannot be known for sure whose a row is. It stays in Inicio, and Clientes says that something may be missing. */
const strayOf = (value) => (value == null || text(value.id) ? null : typeof value !== "object" || Array.isArray(value) ? ` is ${typeof value === "string" ? "string" : kindOf(value)}` : `.id is ${kindOf(value.id)}`);

/**
 * Every row of an application, however many: how many of them are drawn, `fitting` says. Only the installed home endpoint
 * can receive its own optional, reversible completion. `wrong` says which items could not be a row and why: nobody would
 * find out otherwise. Of two with the same `id` the first one is the row, because a button could not tell them apart.
 * `stray` says the same of the rows that do not say well of which client they are.
 * @returns {object[] & { wrong: string[], stray: string[] }}
 */
export function applicationRows(value, app) {
  const source = "app:" + app.id;
  if (value?.schema_version !== "oiksys-work.v1" || !Array.isArray(value.items)) invalid(source);
  const seen = new Set(), wrong = [], stray = [];
  const good = value.items.filter((item, i) => {
    const fault = faultOf(item, seen), lost = fault ? null : strayOf(item.client);
    if (fault) wrong.push(`items[${i}]${fault}`); else seen.add(item.id);
    if (lost) stray.push(`items[${i}].client${lost}`);
    return !fault;
  });
  return Object.assign(good.map(item => {
    const action = item.completion, label = cut(action?.label, LONG.label), past = cut(action?.past, LONG.past);
    const completion = app.home && label && past && Number.isSafeInteger(item.revision) && item.revision >= 0
      ? { endpoint: app.home, label, past } : null;
    return row(source, item.id, "decision", { title: cut(item.title, LONG.title), label: app.label, icon: app.icon, body: cut(item.text, LONG.text),
      client: ownerOf(item.client), context: cut(item.context, LONG.context), due: day(item.due),
      ...(completion && { completion, revision: item.revision }),
      href: app.href + "?item=" + encodeURIComponent(item.id), actions: completion ? ["done", "open"] : ["open"] });
  }), { wrong, stray });
}

// How many rows of applications Inicio draws at once. The rest is counted, found by the search and said beside each client.
// It was chosen, not measured: it is more than anybody reads at once, and the measure was not clear (oiksys-work-v1.md).
export const MOST = 100;
/**
 * What a list draws when the applications send more than fits. The rest of the sources are always whole. What is for today
 * has its room before what is late, and then each group in its order; with several applications, what one does not need is
 * for the others. The rows of `keep` (the open one, the one with the focus) are always there.
 * @param {{ id: string, rows: object[] }[]} groups
 * @returns {{ groups: { id: string, rows: object[], all: number, more: { source: string, n: number }[] }[], more: { source: string, n: number }[] }}  more: how many of each application are not drawn
 */
export function fitting(groups, { most = MOST, keep = [] } = {}) {
  const own = (one) => one.source.startsWith("app:"), sent = new Map(), drawn = new Set(keep);
  for (const { rows } of [...groups].sort((a, b) => (b.id === "today") - (a.id === "today"))) for (const one of rows) if (own(one)) sent.has(one.source) ? sent.get(one.source).push(one.key) : sent.set(one.source, [one.key]);
  let room = most;
  [...sent.values()].sort((a, b) => a.length - b.length).forEach((keys, i, all) => { const share = Math.min(keys.length, Math.floor(room / (all.length - i))); room -= share; for (const key of keys.slice(0, share)) drawn.add(key); });
  const count = (rows) => { const left = new Map(); for (const { source } of rows) left.set(source, (left.get(source) ?? 0) + 1); return [...left].map(([source, n]) => ({ source, n })); };
  const out = groups.map((group) => { const shown = (one) => !own(one) || drawn.has(one.key); return { ...group, all: group.rows.length, rows: group.rows.filter(shown), more: count(group.rows.filter((one) => !shown(one))) }; });
  return { groups: out, more: count(groups.flatMap((group) => group.rows).filter((one) => own(one) && !drawn.has(one.key))) };
}

/** What this person put off (GET /api/work/v1/later): the key of each row and the day it comes back. */
export function laterOf(value) {
  if (value?.schema_version !== "oiksys-work.v1" || !Array.isArray(value.items)) invalid("later");
  return new Map(value.items.filter((item) => text(item?.source) && text(item.id) && day(item.until)).map((item) => [`${item.source}:${item.id}`, item.until]));
}

const localDay = (now) => new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const newest = (rows) => rows.sort((a, b) => time(b.at) - time(a.at));
const time = (value) => { const at = Date.parse(value ?? ""); return Number.isFinite(at) ? at : -Infinity; };

/**
 * The three lists of Inicio. A row is in one of them: put off until a day that has not come, «Más tarde»; a notice,
 * «Ha llegado», with the ones already read apart (`seen`); and the rest, «Te toca», by how urgent its day is: what is
 * for after this week stays there, under «Más adelante». What waits for a person and has no day is for today, and what
 * waits for somebody else, because they have it or have to approve it, comes last: there is nothing to do with it here.
 * @param {object[]} rows  the rows of every source that answered, in any order
 * @param {Map<string, string>} later  laterOf
 * @returns {{ mine: { id: string, rows: object[] }[], arrived: object[], seen: object[], later: object[] }}
 */
export function listsOf(all, later = new Map(), { now = new Date() } = {}) {
  // A piece that is also one of the tasks of Plane is said once, as the task.
  const tasks = new Set(all.filter((one) => one.source === "tasks" && one.href).map((one) => one.href)), rows = all.filter((one) => !(one.plane && tasks.has(one.plane)));
  const today = localDay(now), waiting = rows.filter((one) => !one.sent && later.get(one.key) > today).map((one) => ({ ...one, until: later.get(one.key) }));
  const held = new Set(waiting.map((one) => one.key)), rest = rows.filter((one) => !held.has(one.key));
  // Many rows and few different days: each day is looked at once.
  const days = new Map(), urgency = (due) => days.get(due) ?? days.set(due, urgencyOf(due, { today })).get(due);
  const mine = rest.filter((one) => one.kind !== "notice").map((one) => ({ ...one, urgency: one.sent || one.blocked === "author" ? "others" : one.due ? urgency(one.due) : one.waits ? "today" : "undated" }));
  return {
    mine: GROUPS.map((id) => ({ id, rows: mine.filter((one) => one.urgency === id).sort((a, b) => (a.due ?? "9") < (b.due ?? "9") ? -1 : (a.due ?? "9") > (b.due ?? "9") ? 1 : 0) })).filter((group) => group.rows.length),
    arrived: newest(rest.filter((one) => one.kind === "notice" && one.unread)), seen: newest(rest.filter((one) => one.kind === "notice" && !one.unread)),
    later: waiting.sort((a, b) => (a.until < b.until ? -1 : 1)),
  };
}

/**
 * The same lists by client, for the list of Clientes: what Inicio has for this person about each one, in the order of
 * Inicio and last what was put off. A signal of several clients says to each one how many are theirs. A source that only
 * knows the name counts when it is of one client alone.
 * @param {ReturnType<typeof listsOf>} lists
 * @param {{ id: string, name: string, plane?: string | null }[]} clients  the ones of this person
 * @returns {Map<string, { key: string, title: string, due: string | null, until?: string, place: "mine" | "others" | "arrived" | "later" }[]>}
 */
export function byClient(lists, clients) {
  // Looked up and not searched: with thousands of rows and hundreds of clients, each row would go through all of them.
  const out = new Map(), ids = new Map(), names = new Map();
  for (const one of [...clients].reverse()) { if (one.plane) ids.set(one.plane, one.id); names.set(one.name, names.has(one.name) ? null : one.id); }
  for (const one of clients) ids.set(one.id, one.id);
  const idOf = (client) => (!client ? null : client.id ? ids.get(client.id) : names.get(client.name));
  const say = (row, place) => {
    const each = row.client ? [idOf(row.client)] : (row.ads ?? []).map((ad) => idOf(ad.client));
    for (const id of new Set(each)) if (id) {
      if (!out.has(id)) out.set(id, []);
      out.get(id).push({ key: row.key, title: row.client ? row.title : t[row.source](each.filter((one) => one === id).length), due: row.due, until: row.until, place });
    }
  };
  for (const { id, rows } of lists.mine) for (const row of rows) say(row, id === "others" ? "others" : "mine");
  // The notice that a to-do was given to this person is about one that is already here: the same thing is not counted twice.
  const here = new Set([...flat(lists, "mine"), ...lists.later].map((row) => row.key));
  for (const place of ["arrived", "later"]) for (const row of lists[place]) if (!here.has(row.about?.key)) say(row, place);
  return out;
}

/** How many things wait for this person. */
export const countOf = (lists) => lists.mine.reduce((sum, group) => sum + (group.id === "others" ? 0 : group.rows.length), 0);
/** The rows of a view one after the other, as the arrows walk them. */
export const flat = (lists, view) => (view === "mine" ? lists.mine.flatMap((group) => group.rows) : lists[view]);

/** The row the focus goes to when `key` leaves: the next one, the one before if it was the last, or null. */
export function nextTo(rows, key) {
  const at = rows.findIndex((one) => one.key === key);
  return at < 0 ? null : (rows[at + 1] ?? rows[at - 1] ?? null)?.key ?? null;
}

/** The days «Más tarde» offers: tomorrow, next Monday when it is another day, and in a week. */
export function laterDays(now = new Date()) {
  const noon = Date.parse(localDay(now) + "T12:00:00Z"), plus = (days) => new Date(noon + days * 86400_000).toISOString().slice(0, 10);
  const monday = plus((8 - new Date(noon).getUTCDay()) % 7 || 7), out = [{ id: "tomorrow", until: plus(1) }, { id: "monday", until: monday }, { id: "week", until: plus(7) }];
  return out.filter((one, i) => out.findIndex((other) => other.until === one.until) === i);
}

export { planeLink };
