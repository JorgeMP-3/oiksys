// OikSys frame v1 · Inicio: what each source answers, turned into rows of one shape. No DOM and no React here
// (tests/home-model.test.mjs runs it in Node). A row says what it is (`kind`), when it is for, and which actions it
// admits; what an action does is in work-actions.js, and how a row is drawn, in home-view.js.
//
// Four kinds of row, because they end in different ways (docs/interface-plan.md, section 3):
//   work      a task with an owner; it ends where it lives
//   decision  something that waits for this person; it has its own verb
//   signal    something is going wrong; the row goes when its cause ends, so it only opens
//   notice    somebody said something; «Visto» takes it off this person's list and nobody else's
import { displayDate } from "../../display-dates.js";
import { planeLink, urgencyOf, URGENCY } from "./work-model.js";
import T from "./es-work.js";

const t = T.home;
// By how urgent each one is.
export const GROUPS = URGENCY;
export const VIEWS = ["mine", "arrived"];
// Each view in the address: none is «Te toca».
const VIEW_IN_ADDRESS = { mine: "", arrived: "llegado" };

const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : "");
const list = (value) => (Array.isArray(value) ? value : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (value) => (typeof value === "string" && DAY.test(value) && displayDate(value) ? value : null);
const instant = (value) => (typeof value === "string" && !DAY.test(value) && displayDate(value) ? value : null);
const clientOf = (value) => (text(value?.name) ? { id: text(value.id) || null, name: text(value.name) } : null);
const peopleOf = (value) => list(value).map((person) => ({ id: text(person?.id) || null, name: text(person?.display_name ?? person?.name) })).filter((person) => person.name);
const invalid = (source) => { throw Object.assign(new Error(`${source}_invalid`), { status: 502 }); };

/** What the address says: the view and the open row. Anything it does not know is «Te toca» with nothing open. */
export function placeOf(search) {
  const params = new URLSearchParams(search), asked = params.get("ver") ?? "";
  return { view: VIEWS.find((view) => VIEW_IN_ADDRESS[view] === asked) ?? "mine", open: params.get("abre") || null };
}
/** The query string of a place, with the rest of the address as it was. */
export function addressOf(search, { view, open = null }) {
  const params = new URLSearchParams(search);
  for (const [name, value] of [["ver", VIEW_IN_ADDRESS[view]], ["abre", open]]) value ? params.set(name, value) : params.delete(name);
  const query = params.toString();
  return query ? "?" + query : "";
}

const base = { client: null, context: "", due: null, at: null, href: null, out: false, body: "", facts: [], people: [], actions: [], unread: false };
const row = (source, id, kind, own) => ({ ...base, key: `${source}:${id}`, source, id, kind, ...own });
// What a source sends without an identifier can only be opened. Its key is made of what does not change between two reads.
const nameless = (...parts) => "?" + parts.filter(Boolean).join("|");

/** «Te toca» from GET /api/sections/plan (nexo-plan.v1): the person's tasks. The rest of that answer has its own source. */
export function taskRows(value, { link }) {
  if (value?.schema_version !== "nexo-plan.v1" || !Array.isArray(value.items) || value.state === "unavailable") invalid("plan");
  return value.items.filter((item) => item?.source?.section === "hoy" && text(item.title)).map((item) => {
    const client = clientOf(item.client), people = peopleOf(item.assignees);
    return row("tasks", text(item.id) || nameless(item.href, item.title), "work", { title: text(item.title), client, context: client?.name ?? "", due: day(item.date), body: text(item.reason), people,
      href: link(item.href), out: true, actions: ["openPlane"] });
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
    const name = text(item.work_item.name), client = clientOf(item.client ?? item.project), decides = Boolean(item.approval?.execution_id);
    const id = text(item.approval?.execution_id) || nameless(item.work_item.href, name);
    return row("pieces", id, "decision", { title: name, client, context: [client?.name, text(item.author?.display_name)].filter(Boolean).join(" · "), due: day(item.due_date), body: text(item.note), waits: true, name, format: text(item.format),
      author: text(item.author?.display_name), since: item.since ?? null, approval: item.approval ?? null, href: link(item.work_item.href), out: true,
      actions: [...(decides ? ["review", "approve"] : []), "openPlane"] });
  });
}

// The address of a conversation in its application: any other one is not a link.
const CONVERSATION = /^\/reception\/#rcp_[0-9a-hjkmnp-tv-z]{26}$/;
/** Conversations of GET /api/reception/v1/summary: without a client, somebody has to say whose they are; with one, they have arrived. Each one opens in Recepción. */
export function receptionRows(value) {
  if (value?.schema_version !== "oiksys.reception.summary.v1" || !Array.isArray(value.items)) invalid("reception");
  return Object.assign(value.items.filter((item) => text(item?.id)).map((item) => {
    const channel = t.channels[item.channel] ?? t.sources.reception, client = item.unassigned ? null : clientOf(item.client) ?? clientOf({ name: item.client_name });
    const own = { title: text(item.title) || channel, client, body: text(item.text), at: instant(item.last_message_at), channel, sender: text(item.sender_display), href: CONVERSATION.test(item.href ?? "") ? item.href : null, actions: ["open"] };
    return client ? row("reception", item.id, "notice", { ...own, context: `${client.name} · ${channel}`, unread: true })
      : row("reception", item.id, "decision", { ...own, context: [t.noClient, own.sender].filter(Boolean).join(" · "), waits: true });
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

/**
 * What asks for a look, from GET /api/sections/paid: offers that ended with ads running, ads that go badly and pieces that
 * can already be published. Nobody marks a signal: it goes when its cause ends. Like a decision, it is for today.
 */
export function signalRows(value, { results, pieces }) {
  if (value?.schema_version !== "nexo-paid.v1") invalid("paid");
  const offers = list(value.offer_alerts?.items).filter((item) => text(item?.work_item?.name) && item.active_ads > 0).map((item) => {
    const client = clientOf(item.client ?? item.project), name = text(item.work_item.name);
    return row("offers", text(item.work_item.id) || name, "signal", { waits: true, title: item.state === "vencida" ? t.expired(name) : t.undatedOffer(name), client, context: [client?.name, t.running(item.active_ads)].filter(Boolean).join(" · "),
      ads: list(item.ads).map((ad) => ({ name: text(ad?.name) })).filter((ad) => ad.name), since: instant(item.since) ?? day(item.since), people: peopleOf(item.assignees), href: results, actions: ["see"] });
  });
  const alerts = list(value.alerts?.items).filter((item) => text(item?.ad?.name));
  const clients = [...new Map(alerts.map((item) => clientOf(item.client)).filter(Boolean).map((one) => [one.id ?? one.name, one])).values()];
  const ads = alerts.length ? [row("ads", "alerts", "signal", { waits: true, title: t.ads(alerts.length), client: clients.length === 1 ? clients[0] : null, context: clients.map((one) => one.name).join(" · "),
    ads: alerts.map((item) => ({ name: text(item.ad.name), about: text(item.value), client: clientOf(item.client), since: instant(item.since) ?? day(item.since) })), href: results, actions: ["see"] })] : [];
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
    const who = text(item.actor?.display_name) || t.someone, client = clientOf(item.client ?? item.project);
    return row("notifications", text(item.id) || nameless(item.created_at, item.work_item.href, item.kind), "notice", { title: `${who} ${t.changes[item.kind] ?? t.changes.other} ${text(item.work_item.name)}${item.kind === "state" && text(item.value) ? t.toState(text(item.value)) : ""}`,
      client, context: client?.name ?? "", at: instant(item.created_at), body: text(item.text), unread: !item.read, href: link(item.work_item.href), out: true, actions: ["openPlane"] });
  }), { all: link(value.href) });
}

/** The notices of the agents: the list /agent-notices.js has already checked. */
export function agentRows(notices) {
  return list(notices).map((item) => row("agents", item.id, "notice", { title: item.title, context: item.agent_name, body: item.body, at: instant(item.created_at), unread: !item.read, href: item.link,
    actions: [...(item.read ? [] : ["seen"]), ...(item.link ? ["open"] : [])] }));
}

const localDay = (now) => new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const newest = (rows) => rows.sort((a, b) => time(b.at) - time(a.at));
const time = (value) => { const at = Date.parse(value ?? ""); return Number.isFinite(at) ? at : -Infinity; };

/**
 * The two lists of Inicio: a notice is in «Avisos», with the ones already read apart (`seen`); and the rest, in «Te
 * toca», by how urgent its day is. What waits for a person and has no day is for today.
 * @param {object[]} rows  the rows of every source that answered, in any order
 * @returns {{ mine: { id: string, rows: object[] }[], arrived: object[], seen: object[] }}
 */
export function listsOf(rows, { now = new Date() } = {}) {
  const today = localDay(now);
  const mine = rows.filter((one) => one.kind !== "notice").map((one) => ({ ...one, urgency: one.due ? urgencyOf(one.due, { today }) : one.waits ? "today" : "undated" }));
  return {
    mine: GROUPS.map((id) => ({ id, rows: mine.filter((one) => one.urgency === id).sort((a, b) => (a.due ?? "9") < (b.due ?? "9") ? -1 : (a.due ?? "9") > (b.due ?? "9") ? 1 : 0) })).filter((group) => group.rows.length),
    arrived: newest(rows.filter((one) => one.kind === "notice" && one.unread)), seen: newest(rows.filter((one) => one.kind === "notice" && !one.unread)),
  };
}

/**
 * The same lists by client, for the list of Clientes: what Inicio has for this person about each one, in the order of
 * Inicio and with the notices last. A signal of several clients says to each one how many are theirs. A source that only
 * knows the name counts when it is of one client alone.
 * @param {ReturnType<typeof listsOf>} lists
 * @param {{ id: string, name: string, plane?: string | null }[]} clients  the ones of this person
 * @returns {Map<string, { key: string, title: string, due: string | null, place: "mine" | "arrived" }[]>}
 */
export function byClient(lists, clients) {
  const out = new Map(), called = (name) => { const same = clients.filter((one) => one.name === name); return same.length === 1 ? same[0].id : null; };
  const idOf = (client) => (!client ? null : client.id ? clients.find((one) => one.id === client.id || one.plane === client.id)?.id : called(client.name));
  const say = (row, place) => {
    const each = row.client ? [idOf(row.client)] : (row.ads ?? []).map((ad) => idOf(ad.client));
    for (const id of new Set(each)) if (id) out.set(id, [...(out.get(id) ?? []), { key: row.key, title: row.client ? row.title : t[row.source](each.filter((one) => one === id).length), due: row.due, place }]);
  };
  for (const { rows } of lists.mine) for (const row of rows) say(row, "mine");
  for (const row of lists.arrived) say(row, "arrived");
  return out;
}

/** How many things wait for this person. */
export const countOf = (lists) => lists.mine.reduce((sum, group) => sum + group.rows.length, 0);
/** The rows of a view one after the other, as the arrows walk them. */
export const flat = (lists, view) => (view === "mine" ? lists.mine.flatMap((group) => group.rows) : lists[view]);

/** The row the focus goes to when `key` leaves: the next one, the one before if it was the last, or null. */
export function nextTo(rows, key) {
  const at = rows.findIndex((one) => one.key === key);
  return at < 0 ? null : (rows[at + 1] ?? rows[at - 1] ?? null)?.key ?? null;
}

export { planeLink };
