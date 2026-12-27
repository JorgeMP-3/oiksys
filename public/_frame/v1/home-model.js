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
import { planeLink, readableReason, urgencyOf, URGENCY } from "./work-model.js";
import { CLIENT_ID } from "./client-id.js";
import T from "./es-work.js";

const t = T.home;
// By how urgent each one is, with what an application says that has already happened after today, and last what waits for another person.
export const GROUPS = [...URGENCY.slice(0, 2), "passed", ...URGENCY.slice(2), "others"];
// What there is nothing to do with here: it is seen, and no number counts it.
const UNCOUNTED = new Set(["passed", "others"]);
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
// Why Plane gives no list when nothing has failed: it is off there, or not of this person. As with a 403 or a 404 of a
// whole source, nothing is said of it: the line would be there every day.
const NOT_THEIRS = new Set(["flag_disabled", "forbidden", "not_found"]);
/** The items of a list, that comes alone or as `{ items }`. Null when it could not be read, which is not an empty one. */
const partOf = (part) => {
  const items = Array.isArray(part) ? part : part?.items;
  return Array.isArray(items) && !part.error && part.state !== "unavailable" ? items : NOT_THEIRS.has(part?.reason) ? [] : null;
};
/**
 * What there is to say of an answer besides its rows, and goes with them (`rows.missing`):
 * - `next`, the address of the older ones, and `all`, where all of them are;
 * - `wrong` and `stray`, the items that came badly (`applicationRows`);
 * - `missing`, the parts that could not be read, and `partial`, the ones read by halves: names of `missingNames`;
 * - `more`, what there is besides and where: `{ id, href }`;
 * - `total`, how many wait there in all, also the ones that have not come. Null when it does not say it.
 */
export const about = ({ next = null, all = null, wrong = [], stray = [], missing = [], partial = [], more = [], total = null }) => ({ next, all, wrong, stray, missing, partial, more, total });
const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
/**
 * Whether a source says that it is not here, or not of this person: nothing is said about it. Without their account of
 * Plane, a line above the list of Inicio already says it, and how to connect it.
 */
export const isAbsent = (error) => [403, 404].includes(error?.status) || (error?.status === 409 && error.code === "plane_link_required");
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

// Where each section of the previous Bandeja is now. Its address leads to Inicio with what it had behind it.
const OF_TRAY = { "#ha-entrado": "mine", "#en-mis-piezas": "arrived", "#avisos": "arrived" };
/** The view an address of Bandeja asks for, and whether it is with what was already seen (`?ver=todo`). Null for any other address. */
export function fromTray(search, hash = "") {
  const view = Object.hasOwn(OF_TRAY, hash) ? OF_TRAY[hash] : new URLSearchParams(search).get("ver") === "todo" ? "arrived" : null;
  return view && { view, seen: view === "arrived" };
}

const base = { client: null, context: "", due: null, at: null, href: null, out: false, body: "", facts: [], people: [], revision: null, actions: [], unread: false, urgent: false, shared: false };
const row = (source, id, kind, own) => ({ ...base, key: `${source}:${id}`, source, id, kind, ...own });
// What a source sends without an identifier can only be opened. Its key is made of what does not change between two reads.
const nameless = (...parts) => "?" + parts.filter(Boolean).join("|");

// What the plan takes from another section, under its name: whose it is is not known, and its button is in its own source.
// The date of a conversation is the day it arrived, and not a deadline: what came in before today is for today.
const SECTIONS = { hoy: { area: "tasks" }, paid: { area: "offers", icon: "signal" }, recepcion: { area: "reception", icon: "chat", arrived: true }, "hoy-jev": { area: "ads", icon: "ads", arrived: true } };
// The areas of the plan by the name each one has here. Plane still lists `jev`, that it does not serve any more: it is not missing.
const AREAS = { hoy: "tasks", ofertas: "offers", recepcion: "reception" };
const inZone = (timeZone, options) => { try { return new Intl.DateTimeFormat("sv-SE", { ...options, ...(timeZone ? { timeZone } : {}) }); } catch { return new Intl.DateTimeFormat("sv-SE", options); } };
/**
 * «Te toca» from GET /api/sections/plan (nexo-plan.v1): the person's tasks, and what the plan brings from the offers and
 * from the conversations without a client. Its days are the ones of its own zone (`day`, `timezone`), not of the browser.
 * With an area that could not be read, no row is not «nothing to do»: `missing`, `partial` and `more` say it (`about`).
 * @param {object} value
 * @param {{ link: (href: unknown) => string | null, plane?: string | null }} o  plane: where the rest of it is
 */
export function taskRows(value, { link, plane = null }) {
  if (value?.schema_version !== "nexo-plan.v1" || !Array.isArray(value.items) || value.state === "unavailable") invalid("plan");
  const zone = text(value.timezone) || undefined, days = inZone(zone, { year: "numeric", month: "2-digit", day: "2-digit" }), hours = inZone(zone, { hour: "2-digit", minute: "2-digit" });
  const today = day(value.day), seen = new Set(), keys = new Set();
  const rows = value.items.filter((item) => item && typeof item === "object").map((item) => {
    // A button needs three things: whose row it is, which version was seen and that this person may. Without them it only opens.
    // Of two with the same identifier only the first one has it: a button could not tell them apart.
    const id = text(item.id), own = Boolean(id) && !seen.has(id), can = canOf(item), versioned = own && item.revision != null, client = clientOf(item.client), people = peopleOf(item.assignees);
    const { area = "tasks", icon, arrived = false } = SECTIONS[item.source?.section] ?? {}, at = instant(item.date), on = day(item.date) ?? (at && days.format(new Date(at))), title = text(item.title) || t.untitled;
    if (own) seen.add(id);
    return row("tasks", own ? id : nameless(item.href, title), area === "tasks" ? "work" : "decision", { title, client, context: client?.name ?? "", body: readableReason(text(item.reason), { timeZone: zone }), people, revision: item.revision ?? null, today, urgent: item.urgent === true, shared: item.scope === "shared",
      ...(area === "tasks" ? {} : { from: area, label: t.sources[area], icon }), ...(arrived ? { waits: true, at, since: at ?? on } : { due: on, hour: at ? hours.format(new Date(at)) : "" }),
      href: link(item.href), out: true, actions: [...(versioned && can.has("done") ? ["done"] : []), ...(own ? ["later"] : []), ...(versioned && can.has("assign") ? ["assign"] : []), "openPlane"] });
  }).filter(({ key }) => !keys.has(key) && keys.add(key));
  const parts = Object.entries(value.sources ?? {}).filter(([id, part]) => AREAS[id] && !NOT_THEIRS.has(part?.reason)), named = (state) => parts.filter(([, part]) => part?.state === state).map(([id]) => AREAS[id]);
  // An answer that says it is not whole and does not say what is missing: it is of the tasks, whose plan it is.
  const unsaid = value.state === "partial" && !Object.values(value.sources ?? {}).some((part) => ["partial", "unavailable"].includes(part?.state));
  return Object.assign(rows, about({ missing: named("unavailable"), partial: [...named("partial"), ...(unsaid ? ["tasks"] : [])], more: value.more === true ? [{ id: "tasks", href: plane }] : [] }));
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
// Whoever may not approve a piece may not ask for changes either: it is one permission.
export const DECIDES = new Set(["review", "approve", "changes"]);
/** A piece that turned out to be of this person, once the server has said so: it waits for somebody else, and nothing is decided here. */
export const mineToo = (piece) => ({ ...piece, blocked: "author", context: [piece.client?.name, t.byYou].filter(Boolean).join(" · "), actions: piece.actions.filter((one) => !DECIDES.has(one)) });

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

// The address of a conversation in its application: any other one is not a link.
const CONVERSATION = /^\/reception\/#rcp_[0-9a-hjkmnp-tv-z]{26}$/;
// Who writes, and whether somebody of the team passed it on.
const writes = (sender, item) => [text(sender), item?.forwarded === true ? t.forwarded : ""].filter(Boolean).join(" · ");
/**
 * Conversations of GET /api/reception/v1/summary: without a client, somebody has to say whose they are; with one, they
 * have arrived. The name alone (`client_name`) is what Recepción proposes, and it still waits for somebody to say yes.
 */
export function receptionRows(value) {
  if (value?.schema_version !== "oiksys.reception.summary.v1" || !Array.isArray(value.items)) invalid("reception");
  return Object.assign(value.items.filter((item) => text(item?.id)).map((item) => {
    const channel = t.channels[item.channel] ?? t.sources.reception, can = canOf(item), client = item.unassigned ? null : clientOf(item.client) ?? clientOf({ name: item.client_name });
    const arrived = client && (clientOf(item.client) || can.has("seen")), href = CONVERSATION.test(item.href ?? "") ? item.href : null, open = href ? ["open"] : [];
    const own = { title: text(item.title) || channel, client, body: text(item.text), at: instant(item.last_message_at), channel, sender: writes(item.sender_display, item), answered: item.answered ?? null, href };
    return arrived ? row("reception", item.id, "notice", { ...own, context: `${client.name} · ${channel}`, unread: true, actions: [...(can.has("seen") ? ["seen"] : []), "later", ...open] })
      : row("reception", item.id, "decision", { ...own, proposed: Boolean(client), context: [client ? t.proposed(client.name) : t.noClient, own.sender].filter(Boolean).join(" · "), waits: true, actions: [...(can.has("classify") ? ["classify"] : []), "later", ...open] });
  }), { next: text(value.next_cursor) || null, total: count(value.pending_total) });
}

/**
 * The same conversations where Recepción is not installed, from the intake of Plane: GET /api/sections/inbox
 * (nexo-recepcion.v1). OikSys cannot classify them there, so each one opens where it can be done.
 */
export function inboxRows(value, { link }) {
  if (value?.schema_version !== "nexo-recepcion.v1" || !Array.isArray(value.items)) invalid("inbox");
  return Object.assign(value.items.map((item) => {
    const channel = t.channels[item?.channel] ?? t.sources.reception, place = item?.unassigned === false ? clientOf(item.project) : null, sender = writes(item?.sender, item), href = link(item?.href);
    return row("reception", nameless(text(item?.id) || href, text(item?.received_at)), "decision", { title: text(item?.title) || channel, client: place && { id: null, name: place.name }, context: [place?.name ?? t.noClient, sender].filter(Boolean).join(" · "), body: text(item?.summary),
      at: instant(item?.last_message_at) ?? instant(item?.received_at), channel, sender, waits: true, href, out: true, actions: ["openPlane"] });
  }), { next: text(value.next_cursor?.items) || null, total: count(value.total) });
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
const PROJECT = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/**
 * What asks for a look, from GET /api/sections/paid: offers that ended with ads running, ads that go badly and pieces that
 * can already be published. Nobody marks a signal: it goes when its cause ends, or it can wait. Like a decision, it is for today.
 * A list that could not be read is `missing`. When a list has another page, its count is «at least», and the offers say that there are more.
 */
export function signalRows(value, { results, pieces, link = () => null }) {
  if (value?.schema_version !== "nexo-paid.v1") invalid("paid");
  const parts = { offers: partOf(value.offer_alerts), ads: partOf(value.alerts), ready: partOf(value.ready_to_publish) }, missing = Object.keys(parts).filter((id) => !parts[id]), next = value.next_cursor ?? {};
  // Without a client in the address, Resultados opens the last one this person looked at, which may be another.
  const resultsOf = (client) => results && `${results}?cliente=${CLIENT_ID.test(client?.id ?? "") || PROJECT.test(client?.id ?? "") ? client.id : "todos"}`;
  const offers = list(parts.offers).filter((item) => text(item?.work_item?.name) && item.active_ads > 0).map((item) => {
    const client = clientOf(item.client ?? item.project), name = text(item.work_item.name);
    return row("offers", text(item.work_item.id) || name, "signal", { waits: true, plane: link(item.work_item.href ?? item.href), title: item.state === "vencida" ? t.expired(name) : t.undatedOffer(name), client, context: [client?.name, t.running(item.active_ads)].filter(Boolean).join(" · "),
      ads: list(item.ads).map((ad) => ({ name: text(ad?.name) })).filter((ad) => ad.name), since: instant(item.since) ?? day(item.since), people: peopleOf(item.assignees), href: resultsOf(client), actions: ["see", ...(text(item.work_item.id) ? ["later"] : [])] });
  });
  const alerts = list(parts.ads).filter((item) => text(item?.ad?.name));
  const clients = [...new Map(alerts.map((item) => clientOf(item.client)).filter(Boolean).map((one) => [one.id ?? one.name, one])).values()];
  const ads = alerts.length ? [row("ads", signOf(alerts.map((item) => item.ad.name)), "signal", { waits: true, title: t.ads(alerts.length, Boolean(next.alerts)), short: Boolean(next.alerts), client: clients.length === 1 ? clients[0] : null, context: clients.map((one) => one.name).join(" · "),
    ads: alerts.map((item) => ({ name: text(item.ad.name), about: text(item.value), client: clientOf(item.client), since: instant(item.since) ?? day(item.since) })), href: resultsOf(clients.length === 1 ? clients[0] : null), actions: ["see", "later"] })] : [];
  const ready = list(parts.ready).filter((item) => text(item?.work_item?.name)).map((item) => ({ name: text(item.work_item.name), client: clientOf(item.client ?? item.project) }));
  return Object.assign([...offers, ...ads, ...(ready.length ? [row("ready", "pieces", "signal", { waits: true, title: t.ready(ready.length, Boolean(next.ready_to_publish)), short: Boolean(next.ready_to_publish), context: [...new Set(ready.map((one) => one.client?.name).filter(Boolean))].join(" · ") || t.readyAbout, ads: ready, href: pieces && pieces + "?paso=publicar", actions: ["see"] })] : [])],
    about({ missing, more: next.offer_alerts ? [{ id: "offers", href: resultsOf() }] : [] }));
}

/** What the applications say about the person's clients, from GET /api/inicio/avisos: seven days, one line per client and matter. It has no identifier, so it only opens. */
export function clientRows(value) {
  if (value?.schema_version !== "oiksys.bff.avisos.v1" || !Array.isArray(value.avisos)) invalid("clients");
  return value.avisos.filter((item) => text(item?.titulo) && /^\/[a-z]/.test(item.enlace ?? "")).map((item) => {
    const client = clientOf({ id: item.cliente?.id, name: item.cliente?.nombre });
    return row("clients", nameless(item.app, item.tipo, client?.id), "notice", { title: text(item.titulo) + (item.cuantos > 1 ? ` (${item.cuantos})` : ""), client, context: client?.name ?? "", at: instant(item.ultimo_en), unread: true, href: item.enlace, actions: ["open"] });
  });
}

/**
 * The notifications of Plane, from GET /api/sections/notifications. The ones already read are kept apart (listsOf). It
 * gives the latest ones, and says how many have not been read in all.
 */
export function notificationRows(value, { link }) {
  if (value?.schema_version !== "nexo-notificaciones.v1" || !Array.isArray(value.items)) invalid("notifications");
  const { total, mentions } = value.unread ?? {}, unread = [count(total), count(mentions)].filter((n) => n !== null);
  // What it changed to, when it says it: a state or a priority.
  const to = ({ kind, value: now }) => (kind === "state" && text(now) ? t.toState(text(now)) : kind === "priority" && Object.hasOwn(t.priorities, now ?? "") ? t.toPriority(t.priorities[now]) : "");
  return Object.assign(value.items.filter((item) => item && typeof item === "object").map((item) => {
    const work = item.work_item ?? {}, name = text(work.name) || text(work.key) || t.aPiece, who = text(item.actor?.display_name) || t.someone, client = clientOf(item.client ?? item.project), own = Boolean(text(item.id)), can = canOf(item);
    return row("notifications", text(item.id) || nameless(item.created_at, work.href, item.kind), "notice", { title: `${who} ${t.changes[item.kind] ?? t.changes.other} ${name}${to(item)}`, code: text(work.key),
      client, context: client?.name ?? "", at: instant(item.created_at), body: text(item.text), unread: !item.read, href: link(work.href), out: true, actions: [...(own && !item.read && can.has("seen") ? ["seen"] : []), ...(own && !item.read ? ["later"] : []), "openPlane"] });
  }), { all: link(value.href), total: unread.length ? unread.reduce((sum, n) => sum + n) : null });
}

/** The notices of the agents: the list /agent-notices.js has already checked. */
export function agentRows(notices) {
  return list(notices).map((item) => row("agents", item.id, "notice", { title: item.title, context: item.agent_name, body: item.body, at: instant(item.created_at), unread: !item.read, href: item.link,
    actions: [...(item.read ? [] : ["seen", "later"]), ...(item.link ? ["open"] : [])] }));
}

/** The to-do list of OikSys, for a company without a task manager: GET /api/work/v1/todos (oiksys-work.v1). */
export function todoRows(value) {
  if (value?.schema_version !== "oiksys-work.v1" || !Array.isArray(value.items)) invalid("todos");
  return value.items.filter((item) => text(item?.id) && text(item.title) && !item.done).map((item) => {
    const client = clientOf(item.client), can = item.revision == null ? new Set() : canOf(item);
    return row("todos", item.id, "work", { title: text(item.title), client, context: client?.name ?? "", due: day(item.due), body: text(item.note), people: peopleOf(item.assignee ? [item.assignee] : []), revision: item.revision ?? null, actions: [...(can.has("done") ? ["done"] : []), "later", ...(can.has("assign") ? ["assign"] : []), ...["edit", "delete"].filter((one) => can.has(one))] });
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
    const passed = item.done === true, completion = app.home && label && past && Number.isSafeInteger(item.revision) && item.revision >= 0
      ? { endpoint: app.home, label, past, ...(passed && { undoes: true }) } : null;
    return row(source, item.id, "decision", { title: cut(item.title, LONG.title), label: app.label, icon: app.icon, body: cut(item.text, LONG.text),
      client: ownerOf(item.client), context: cut(item.context, LONG.context), due: day(item.due), ...(passed && { passed }),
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
 * this person has made and somebody else has to approve comes last: there is nothing to do with it here.
 * @param {object[]} rows  the rows of every source that answered, in any order
 * @param {Map<string, string>} later  laterOf
 * @returns {{ mine: { id: string, rows: object[] }[], arrived: object[], seen: object[], later: object[] }}
 */
export function listsOf(all, later = new Map(), { now = new Date(), first = false } = {}) {
  // A piece that is also one of the tasks of Plane is said once, as the task. What the plan brings from the offers or from
  // the conversations is said by their own source when it has it too, which knows more of it: only the plan knows that it is urgent or of the whole team.
  const tasks = new Set(all.filter((one) => one.source === "tasks" && !one.from && one.href).map((one) => one.href)), told = new Set(all.filter((one) => one.source !== "tasks").map((one) => `${one.source} ${one.plane ?? one.href}`));
  const plan = new Map(all.filter((one) => one.from && one.href).map((one) => [`${one.from} ${one.href}`, one])), inPlan = (one) => (one.source === "tasks" ? null : plan.get(`${one.source} ${one.plane ?? one.href}`));
  const rows = all.filter((one) => (one.source === "pieces" ? !(one.plane && tasks.has(one.plane)) : !(one.from && one.href && told.has(`${one.from} ${one.href}`)))).map((one) => (inPlan(one) ? { ...one, urgent: inPlan(one).urgent, shared: inPlan(one).shared } : one));
  const today = localDay(now), waiting = rows.filter((one) => later.get(one.key) > today).map((one) => ({ ...one, until: later.get(one.key) }));
  const held = new Set(waiting.map((one) => one.key)), rest = rows.filter((one) => !held.has(one.key));
  // Many rows and few different days: each day is looked at once.
  const days = new Map(), urgency = (due, from = today) => { const key = due + from; return days.get(key) ?? days.set(key, urgencyOf(due, { today: from })).get(key); };
  const mine = rest.filter((one) => one.kind !== "notice").map((one) => ({ ...one, urgency: one.passed ? "passed" : one.blocked === "author" ? "others" : one.due ? urgency(one.due, one.today ?? today) : one.waits ? "today" : "undated" }));
  const groups = GROUPS.map((id) => ({ id, rows: mine.filter((one) => one.urgency === id).sort((a, b) => (a.due ?? "9") < (b.due ?? "9") ? -1 : (a.due ?? "9") > (b.due ?? "9") ? 1 : 0) })).filter((group) => group.rows.length);
  return {
    mine: first ? firstOf(groups) : groups,
    arrived: newest(rest.filter((one) => one.kind === "notice" && one.unread)), seen: newest(rest.filter((one) => one.kind === "notice" && !one.unread)),
    later: waiting.sort((a, b) => (a.until < b.until ? -1 : 1)),
  };
}

/**
 * One answer to what goes first: what is late and what somebody marked as urgent are one group at the top, in that order,
 * and not two marks in two places. Nothing else moves.
 */
export function firstOf(groups) {
  const cannot = (id) => (one) => id === "late" || (one.urgent && !UNCOUNTED.has(id)), top = groups.flatMap(({ id, rows }) => rows.filter(cannot(id)));
  return [{ id: "first", rows: top }, ...groups.map(({ id, rows }) => ({ id, rows: rows.filter((one) => !cannot(id)(one)) }))].filter((group) => group.rows.length);
}

/** Whose a row is: a client, or those of the ads or the pieces it adds up. */
const ownersIn = (row) => (row.client ? [row.client] : (row.ads ?? []).map((ad) => ad.client)).filter((one) => one?.id || one?.name);
/**
 * Two clients may have the same name (oiksys-client-registry-v1), so what tells them apart is their identifier. A row that
 * comes with the name alone is of the only client that has it; when several do, nobody knows whose it is and it goes by itself.
 */
function tellApart(groups, known) {
  const names = new Map(), ids = new Map(), registered = ({ id }) => CLIENT_ID.test(id ?? "");
  for (const one of [...groups.flatMap(({ rows }) => rows.flatMap(ownersIn)), ...known]) if (registered(one) && one.name) names.set(one.id, one.name);
  for (const [id, name] of names) ids.set(name, ids.has(name) ? null : id);
  return { names, idsOf: (row) => new Set(ownersIn(row).map((one) => (registered(one) ? one.id : ids.get(one.name) ?? one.name)).filter(Boolean)) };
}
/**
 * The clients there is something of in these groups, each with how many rows are of it, counted as countOf does.
 * @param {{ id: string, name: string }[]} [known]  the clients of this person, for the row that brings only the identifier or only the name
 */
export function clientsIn(groups, known = []) {
  const many = new Map(), { names, idsOf } = tellApart(groups, known);
  for (const { id, rows } of groups) for (const row of rows) for (const own of idsOf(row)) many.set(own, (many.get(own) ?? 0) + (UNCOUNTED.has(id) ? 0 : 1));
  return [...many].map(([id, n]) => ({ id, name: names.get(id) ?? id, n })).filter(({ name }) => !CLIENT_ID.test(name)).sort((a, b) => a.name.localeCompare(b.name, "es") || (a.id < b.id ? -1 : 1));
}
/** The groups with only what is of one client. A row that adds up several is not theirs alone: it goes apart, at the end, or after what is late and urgent when one of them is. */
export function onlyOf(groups, id, known = []) {
  const { idsOf } = tellApart(groups, known), own = groups.map((group) => ({ ...group, rows: group.rows.filter((row) => idsOf(row).has(id)) })), alone = (row) => idsOf(row).size === 1;
  const shared = { id: "shared", rows: own.flatMap((group) => group.rows.filter((row) => !alone(row))) }, theirs = own.map((group) => ({ ...group, rows: group.rows.filter(alone) })), top = ({ id }) => id === "first" || id === "late";
  return (shared.rows.some((row) => row.urgent || row.urgency === "late") ? [...theirs.filter(top), shared, ...theirs.filter((group) => !top(group))] : [...theirs, shared]).filter((group) => group.rows.length);
}

/**
 * The same lists by client, for the list of Clientes: what Inicio has for this person about each one, in the order of
 * Inicio and last what was put off. A signal of several clients says to each one how many are theirs. A source that only
 * knows the name counts when it is of one client alone.
 * @param {ReturnType<typeof listsOf>} lists
 * @param {{ id: string, name: string, plane?: string | null }[]} clients  the ones of this person
 * @returns {Map<string, { key: string, title: string, due: string | null, late: boolean, until?: string, place: "mine" | "passed" | "others" | "arrived" | "later" }[]>}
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
      out.get(id).push({ key: row.key, title: row.client ? row.title : t[row.source](each.filter((one) => one === id).length, row.short), due: row.due, late: row.urgency === "late", until: row.until, place });
    }
  };
  for (const done of [false, true]) for (const { id, rows } of lists.mine) if ((id === "passed") === done) for (const row of rows) say(row, UNCOUNTED.has(id) ? id : "mine");
  for (const place of ["arrived", "later"]) for (const row of lists[place]) say(row, place);
  return out;
}

/** A conversation that somebody has to say whose it is: where the old address `/next/#por-clasificar` leads. */
export const toClassify = (row) => row.kind === "decision" && (row.source === "reception" || row.from === "reception");
/** How many things wait for this person. */
export const countOf = (lists) => lists.mine.reduce((sum, group) => sum + (UNCOUNTED.has(group.id) ? 0 : group.rows.length), 0);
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
