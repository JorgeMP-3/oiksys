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
import { programName } from "./agents-model.js";
import { approvalsOf } from "../../format-candidates.js";
import { CLIENT_ID, refsOf } from "./client-id.js";
import { planeLink, readableReason, urgencyOf, URGENCY } from "./work-model.js";
import { placeOfProblem } from "./problems-model.js";
import T from "./es-work.js";

const t = T.home;
// What cannot wait, together and on top: what is past its day, and what somebody marked as urgent, whatever its day is.
// After it, the rest by day. What nobody has confirmed has no day and is never many (home-view.js): it goes after everything
// that has one, and before the tasks without a day, which can be a long list.
const DAYS = [...URGENCY.slice(0, -1), "unconfirmed", ...URGENCY.slice(-1)];
export const GROUPS = ["first", ...DAYS.filter((id) => id !== "late")];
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
 * - `missing`, the parts that could not be read, and `partial`, the ones read by halves: names of `missingNames`;
 * - `lacking`, the clients of whom something will not come however many times it is asked for: only their page says it;
 * - `more`, what there is besides and where: `{ id, href }`;
 * - `total`, how many wait there in all, also the ones that have not come. Null when it does not say it.
 */
export const about = ({ next = null, all = null, missing = [], partial = [], lacking = [], more = [], total = null }) => ({ next, all, missing, partial, lacking, more, total });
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
  return { view: VIEWS.find((view) => VIEW_IN_ADDRESS[view] === asked) ?? "mine", open: params.get("abre") || null, only: inAddress(params.get("cliente")) };
}
// The client whose things are seen: an identifier. Without one a client is only a name, and no name goes in an address.
const inAddress = (only) => (CLIENT_ID.test(only ?? "") ? only : "");
/** The query string of a place, with the rest of the address as it was: also the client, unless `only` says another one or none. */
export function addressOf(search, { view, open = null, only }) {
  const params = new URLSearchParams(search);
  for (const [name, value] of [["ver", VIEW_IN_ADDRESS[view]], ["abre", open], ...(only === undefined ? [] : [["cliente", inAddress(only)]])]) value ? params.set(name, value) : params.delete(name);
  const query = params.toString();
  return query ? "?" + query : "";
}

// The prepared change has its own row. Neither the title nor the connector chooses a link or an action.
export function proposalRows({ proposals }) {
  const clean = s => s.replace(/[\p{Cc}\p{Cf}]/gu, " ");
  return proposals.map(one => {
    const { id, client, program, at, title, state, revision } = one;
    const hand = one.action === "plane-tasks.handover@1";
    if (one.result !== "prepared" || !instant(at) || (hand ? !text(one.receiver) : one.action !== "plane-tasks.finish@1")
        || ![id, client?.id, client?.name, program, title, state, revision].every(text)) throw new Error("invalid proposal");
    const label = hand ? T.proposal.handover : T.proposal.label;
    const agent = T.proposal.agent(programName(program, 60), one.verified === true);
    return row("proposals", id, "decision", { title: clean(title), at, waits: true, client, actions: ["review"], label, icon: "task",
      context: [label, client.name].join(" · "), proposal: { program: agent, state: clean(state), revision,
        receiver: hand ? clean(one.receiver) : null } });
  });
}

const base = { client: null, context: "", due: null, at: null, href: null, out: false, body: "", facts: [], people: [], actions: [], unread: false, urgent: false, shared: false };
export const row = (source, id, kind, own) => ({ ...base, key: `${source}:${id}`, source, id, kind, ...own });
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
    // Of two with the same identifier only the first one has it: the address of an open row could not tell them apart.
    const id = text(item.id), own = Boolean(id) && !seen.has(id), client = clientOf(item.client), people = peopleOf(item.assignees);
    const { area = "tasks", icon, arrived = false } = SECTIONS[item.source?.section] ?? {}, at = instant(item.date), on = day(item.date) ?? (at && days.format(new Date(at))), title = text(item.title) || t.untitled;
    if (own) seen.add(id);
    return row("tasks", own ? id : nameless(item.href, title), area === "tasks" ? "work" : "decision", { title, client, context: client?.name ?? "", body: readableReason(text(item.reason), { timeZone: zone }), people, today, urgent: item.urgent === true, shared: item.scope === "shared",
      ...(area === "tasks" ? {} : { from: area, label: t.sources[area], icon }), ...(arrived ? { waits: true, at, since: at ?? on } : { due: on, hour: at ? hours.format(new Date(at)) : "" }),
      href: link(item.href), out: true, actions: ["openPlane"] });
  }).filter(({ key }) => !keys.has(key) && keys.add(key));
  const parts = Object.entries(value.sources ?? {}).filter(([id, part]) => AREAS[id] && !NOT_THEIRS.has(part?.reason)), named = (state) => parts.filter(([, part]) => part?.state === state).map(([id]) => AREAS[id]);
  // An answer that says it is not whole and does not say what is missing: it is of the tasks, whose plan it is.
  const unsaid = value.state === "partial" && !Object.values(value.sources ?? {}).some((part) => ["partial", "unavailable"].includes(part?.state));
  return Object.assign(rows, about({ missing: named("unavailable"), partial: [...named("partial"), ...(unsaid ? ["tasks"] : [])], more: value.more === true ? [{ id: "tasks", href: plane }] : [] }));
}

/**
 * What tells a piece from another one with the same execution. The list of Inicio and the one of a client come from the
 * same place, so it is the same in both.
 */
export const pieceOf = (item) => JSON.stringify([item?.what, item?.work_item?.id, item?.work_item?.href, item?.work_item?.name, item?.format].map((value) => value ?? null));

/**
 * The pieces that wait for a review, from GET /api/sections/studio (`to_review`), for whoever approves
 * (`capabilities.format_approvals`): for the rest it is not a decision of theirs. Which ones can be decided here, the
 * same rule as in Piezas says it (format-candidates.js); any other piece opens where it lives.
 */
export function pieceRows(value, { link, approves = false }) {
  if (!["nexo-estudio.v1", "nexo-estudio.v2"].includes(value?.schema_version)) invalid("studio");
  const items = partOf(value.to_review);
  if (!items) invalid("studio");
  const approvals = new Map(approvalsOf(items).map((approval, i) => [items[i], approval]));
  // Its execution names a piece also when it cannot be decided here: the page of a client leads to it by that name. Of
  // two with the same one, it is of the one that can be decided, or of the first.
  const named = new Map();
  for (const item of items) { const id = text(item?.approval?.execution_id); if (id && (!named.has(id) || approvals.get(item))) named.set(id, item); }
  return (approves ? items : []).filter((item) => text(item?.work_item?.name)).map((item) => {
    const name = text(item.work_item.name), client = clientOf(item.client ?? item.project), approval = approvals.get(item);
    const execution = text(item.approval?.execution_id), id = named.get(execution) === item ? execution : nameless(item.work_item.href, name);
    return row("pieces", id, "decision", { title: name, piece: pieceOf(item), client, context: [client?.name, text(item.author?.display_name)].filter(Boolean).join(" · "), due: day(item.due_date), body: text(item.note), waits: true, name, format: text(item.format),
      author: text(item.author?.display_name), since: item.since ?? null, approval, href: link(item.work_item.href), out: true,
      actions: [...(approval ? ["review", "approve"] : []), "openPlane"] });
  });
}
/** Looking at a piece to approve it and approving it are one permission. */
export const DECIDES = new Set(["review", "approve"]);
/** A piece that turned out to be of this person, once the server has said so: somebody else approves it, and nothing is decided here. */
export const mineToo = (piece) => ({ ...piece, blocked: "author", actions: piece.actions.filter((one) => !DECIDES.has(one)) });

// The address of a conversation in its application: any other one is not a link.
const CONVERSATION = /^\/reception\/#rcp_[0-9a-hjkmnp-tv-z]{26}$/;
// Who writes, and whether somebody of the team passed it on.
const writes = (sender, item) => [text(sender), item?.forwarded === true ? t.forwarded : ""].filter(Boolean).join(" · ");
/**
 * Conversations of GET /api/reception/v1/summary: without a client, somebody has to say whose they are; with one, they
 * have arrived. Each one opens in Recepción. The name alone (`client_name`) is what Recepción proposes, and it still waits for somebody to say yes.
 */
export function receptionRows(value) {
  if (value?.schema_version !== "oiksys.reception.summary.v1" || !Array.isArray(value.items)) invalid("reception");
  return Object.assign(value.items.filter((item) => text(item?.id)).map((item) => {
    const channel = t.channels[item.channel] ?? t.sources.reception, arrived = item.unassigned ? null : clientOf(item.client), client = arrived ?? (item.unassigned ? null : clientOf({ name: item.client_name }));
    const own = { title: text(item.title) || channel, client, body: text(item.text), at: instant(item.last_message_at), channel, sender: writes(item.sender_display, item), href: CONVERSATION.test(item.href ?? "") ? item.href : null, actions: ["open"] };
    return arrived ? row("reception", item.id, "notice", { ...own, context: `${client.name} · ${channel}`, unread: true })
      : row("reception", item.id, "decision", { ...own, proposed: Boolean(client), context: [client ? t.proposed(client.name) : t.noClient, own.sender].filter(Boolean).join(" · "), waits: true });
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

/**
 * What asks for a look, from GET /api/sections/paid: offers that ended with ads running, ads that go badly and pieces that
 * can already be published. Nobody marks a signal: it goes when its cause ends. Like a decision, it is for today.
 * A list that could not be read is `missing`. When a list has another page, its count is «at least», and the offers say that there are more.
 * `hrefs` says where each kind is looked at (home-reads.js): `offers`, `ads` and `ready`.
 */
export function signalRows(value, { link = () => null, ...hrefs }) {
  if (value?.schema_version !== "nexo-paid.v1") invalid("paid");
  const parts = { offers: partOf(value.offer_alerts), ads: partOf(value.alerts), ready: partOf(value.ready_to_publish) }, missing = Object.keys(parts).filter((id) => !parts[id]), next = value.next_cursor ?? {};
  const offers = list(parts.offers).filter((item) => text(item?.work_item?.name) && item.active_ads > 0).map((item) => {
    const client = clientOf(item.client ?? item.project), name = text(item.work_item.name);
    return row("offers", text(item.work_item.id) || name, "signal", { waits: true, plane: link(item.work_item.href ?? item.href), title: item.state === "vencida" ? t.expired(name) : t.undatedOffer(name), client, context: [client?.name, t.running(item.active_ads)].filter(Boolean).join(" · "),
      ads: list(item.ads).map((ad) => ({ name: text(ad?.name) })).filter((ad) => ad.name), since: instant(item.since) ?? day(item.since), people: peopleOf(item.assignees), href: hrefs.offers, actions: ["see"] });
  });
  const alerts = list(parts.ads).filter((item) => text(item?.ad?.name));
  const clients = [...new Map(alerts.map((item) => clientOf(item.client)).filter(Boolean).map((one) => [one.id ?? one.name, one])).values()];
  const ads = alerts.length ? [row("ads", "alerts", "signal", { waits: true, title: t.ads(alerts.length, Boolean(next.alerts)), short: Boolean(next.alerts), client: clients.length === 1 ? clients[0] : null, context: clients.map((one) => one.name).join(" · "),
    ads: alerts.map((item) => ({ name: text(item.ad.name), about: text(item.value), client: clientOf(item.client), since: instant(item.since) ?? day(item.since) })), href: hrefs.ads, actions: ["see"] })] : [];
  const ready = list(parts.ready).filter((item) => text(item?.work_item?.name)).map((item) => ({ name: text(item.work_item.name), client: clientOf(item.client ?? item.project) }));
  return Object.assign([...offers, ...ads, ...(ready.length ? [row("ready", "pieces", "signal", { waits: true, title: t.ready(ready.length, Boolean(next.ready_to_publish)), short: Boolean(next.ready_to_publish), context: [...new Set(ready.map((one) => one.client?.name).filter(Boolean))].join(" · ") || t.readyAbout, ads: ready, href: hrefs.ready, actions: ["see"] })] : [])],
    about({ missing, more: next.offer_alerts ? [{ id: "offers", href: hrefs.offers }] : [] }));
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
    const work = item.work_item ?? {}, name = text(work.name) || text(work.key) || t.aPiece, who = text(item.actor?.display_name) || t.someone, client = clientOf(item.client ?? item.project);
    return row("notifications", text(item.id) || nameless(item.created_at, work.href, item.kind), "notice", { title: `${who} ${t.changes[item.kind] ?? t.changes.other} ${name}${to(item)}`, code: text(work.key),
      client, context: client?.name ?? "", at: instant(item.created_at), body: text(item.text), unread: !item.read, href: link(work.href), out: true, actions: ["openPlane"] });
  }), { all: link(value.href), total: unread.length ? unread.reduce((sum, n) => sum + n) : null });
}

/** The notices of the agents: the list /agent-notices.js has already checked. */
export function agentRows(notices) {
  return list(notices).map((item) => row("agents", item.id, "notice", { title: item.title, context: item.agent_name, body: item.body, at: instant(item.created_at), unread: !item.read, href: item.link,
    actions: [...(item.read ? [] : ["seen"]), ...(item.link ? ["open"] : [])] }));
}

const TOLD = ["told", "answered", "solved", "reopened"];
/**
 * What people tell to whoever administers, and what they are answered (oiksys-problems.v1). The first waits for this person
 * until somebody answers; the rest is news, and goes when they have read it.
 */
export function problemRows(value, { page }) {
  if (value?.schema_version !== "oiksys-problems.v1" || !Array.isArray(value.items)) invalid("problems");
  return Object.assign(value.items.filter((item) => text(item?.id) && text(item.title) && TOLD.includes(item.what)).map((item) => {
    const asks = item.what === "told", tool = item.kind === "tool", who = text(item.from?.name) || t.someone;
    return row("problems", item.id, asks ? "decision" : "notice", { title: text(item.title), context: (asks && tool ? t.told.asked : t.told[item.what])(who), body: text(item.text), at: instant(item.at), last: item.last,
      ...(tool ? { icon: "tool", label: t.aTool } : {}), ...(asks ? { since: instant(item.at) } : { unread: true }), href: placeOfProblem(page, item.id), actions: [...(asks || !item.last ? [] : ["seen"]), "open"] });
  }), about({ more: value.more > 0 ? [{ id: "problems", href: `${page}?ver=problemas` }] : [] }));
}

const LONG = { title: 200, context: 120, client: 200, text: 2000 };
const short = (value, most) => Boolean(text(value)) && Array.from(value).length <= most;
/** Whether an application says well how a row is finished (`completion`), or does not offer it. `revision` goes back as it came. */
const finishes = ({ completion, revision }) => completion == null || (short(completion.label, 40) && short(completion.past, 60) && (completion.about == null || short(completion.about, 160)) && (Number.isSafeInteger(revision) || short(revision, 200)));
const cut = (value, most) => { const whole = text(value); return whole.length > most ? Array.from(whole).slice(0, most - 1).join("").trimEnd() + "…" : whole; };
/**
 * The rows of an application of the installation (oiksys-work.v1, «Installed applications»): each one opens in it. Its
 * `client` may have only the identifier. One that cannot be a row, or two that a link could not tell apart, and nothing of
 * that answer is believed: Inicio says that the application could not be read, and not that there is less to do. With
 * `incomplete`, others of this person may be missing. `true`, and asking again may bring them: it is `partial`, as any other source
 * that was read by halves. A list, and they will not come: it is of those clients (`lacking`).
 */
export function applicationRows(value, app) {
  const source = "app:" + app.id, seen = new Set(), said = (value) => value == null || typeof value === "string";
  const right = ({ id, title, due, client, context, text: body }) => text(id) && text(title) && !seen.has(id) && said(context) && said(body) && (due == null || day(due))
    && (client == null || ((text(client.id) || text(client.name)) && said(client.id) && said(client.name)));
  const some = Array.isArray(value?.incomplete) ? value.incomplete : null;
  if (value?.schema_version !== "oiksys-work.v1" || !Array.isArray(value.items) || !(some ? some.every(text) : [undefined, true, false].includes(value.incomplete))) invalid(source);
  const rows = value.items.map((item) => {
    if (!item || !right(item) || !finishes(item)) invalid(source);
    seen.add(item.id);
    const client = item.client ? { id: text(item.client.id) || null, name: cut(item.client.name, LONG.client) } : null, { completion } = item;
    return row(source, item.id, "decision", { title: cut(item.title, LONG.title), label: app.label, icon: app.icon, client, context: cut(item.context, LONG.context), due: day(item.due), body: cut(item.text, LONG.text),
      href: app.href + "?item=" + encodeURIComponent(item.id), actions: completion ? ["finish", "open"] : ["open"],
      ...(completion ? { finish: { url: app.home, revision: item.revision, label: text(completion.label), past: text(completion.past), about: text(completion.about) } } : {}) });
  });
  return Object.assign(rows, about({ partial: value.incomplete === true ? [source] : [], lacking: some ?? [] }));
}

const localDay = (now, timeZone) => inZone(timeZone, { year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
const newest = (rows) => rows.sort((a, b) => time(b.at) - time(a.at));
const time = (value) => { const at = Date.parse(value ?? ""); return Number.isFinite(at) ? at : -Infinity; };

/**
 * The two lists of Inicio: a notice is in «Avisos», with the ones already read apart (`seen`); and the rest, in «Te
 * toca»: what cannot wait, and then by day. What waits for a person and has no day is for today.
 * @param {object[]} all  the rows of every source that answered, in any order
 * @param {{ now?: Date, timeZone?: string }} [o]  `timeZone`, the company's: today is its day, wherever this browser is. A row with a `today` of its own keeps it
 * @returns {{ mine: { id: string, rows: object[] }[], arrived: object[], seen: object[] }}
 */
export function listsOf(all, { now = new Date(), timeZone } = {}) {
  // What the plan brings from the offers or from the conversations is said by their own source when it has it too, which
  // knows more of it: only the plan knows that it is urgent or of the whole team.
  const told = new Set(all.filter((one) => one.source !== "tasks").map((one) => `${one.source} ${one.plane ?? one.href}`));
  const plan = new Map(all.filter((one) => one.from && one.href).map((one) => [`${one.from} ${one.href}`, one])), inPlan = (one) => (one.source === "tasks" ? null : plan.get(`${one.source} ${one.plane ?? one.href}`));
  const rows = all.filter((one) => !(one.from && one.href && told.has(`${one.from} ${one.href}`))).map((one) => (inPlan(one) ? { ...one, urgent: inPlan(one).urgent, shared: inPlan(one).shared } : one));
  // Each row carries the day it was compared with: whoever writes «hoy» beside it says the same as its group.
  const companyDay = localDay(now, timeZone);
  const mine = rows.filter((one) => one.kind !== "notice").map((one) => { const today = one.today ?? companyDay; return { ...one, today, urgency: one.due ? urgencyOf(one.due, { today }) : one.waits ? "today" : one.source === "unconfirmed" ? "unconfirmed" : "undated" }; });
  const byDay = (id) => mine.filter((one) => one.urgency === id).sort((a, b) => (a.due ?? "9") < (b.due ?? "9") ? -1 : (a.due ?? "9") > (b.due ?? "9") ? 1 : 0), days = DAYS.map((id) => ({ id, rows: byDay(id) }));
  return {
    // The oldest of what is late is the first of all.
    mine: [{ id: "first", rows: days.flatMap(({ rows }) => rows.filter(cannotWait)) }, ...days.map(({ id, rows }) => ({ id, rows: rows.filter((one) => !cannotWait(one)) }))].filter((group) => group.rows.length),
    arrived: newest(rows.filter((one) => one.kind === "notice" && one.unread)), seen: newest(rows.filter((one) => one.kind === "notice" && !one.unread)),
  };
}

/** What goes first: a row past its day, or that somebody marked as urgent. */
export const cannotWait = (one) => one.urgency === "late" || one.urgent;

// Whose a row is: its client, or the ones of everything it brings together.
const ownersOf = (row) => (row.client ? [row.client] : (row.ads ?? []).map((ad) => ad.client)).filter((one) => one?.id || one?.name);
/**
 * Which client each row is of, by one key. Not every source knows the identifier of OikSys: a name alone is of the client
 * that has it, and when two have it, of neither: `unsure`, which is said, and not given to one of them. Without the list of
 * their clients (`null`) nobody knows whether two have it.
 */
function whose(groups, clients) {
  const names = new Map(), called = new Map(), known = ({ id }) => CLIENT_ID.test(id ?? "");
  for (const one of [...clients ?? [], ...groups.flatMap(({ rows }) => rows.flatMap(ownersOf))]) if (known(one) && one.name) { names.set(one.id, one.name); called.set(one.name, new Set(called.get(one.name)).add(one.id)); }
  const keyOf = (one) => { const same = called.get(one.name); return known(one) ? one.id : clients && same?.size === 1 ? [...same][0] : one.name; };
  return { names, unsure: (key) => called.get(key)?.size > (clients ? 1 : 0), keysOf: (row) => new Set(ownersOf(row).map(keyOf).filter(Boolean)) };
}
/**
 * The clients there is something of in «Te toca», by name, and how many things. Two with the same name come with `ref`,
 * the end of their reference; what may be of either of them comes apart, `unsure`.
 * @param {{ id: string, name: string }[] | null} [clients]  the ones of this person, or null when they are not known: another one with the same name may have nothing here
 * @returns {{ id: string, name: string, n: number, ref: string, unsure: boolean }[]}
 */
export function clientsIn(groups, clients = []) {
  const { names, unsure, keysOf } = whose(groups, clients), many = new Map();
  for (const row of groups.flatMap(({ rows }) => rows)) for (const key of keysOf(row)) many.set(key, (many.get(key) ?? 0) + 1);
  const all = [...many].map(([id, n]) => ({ id, name: names.get(id) ?? id, n, unsure: unsure(id) })).filter(({ name }) => !CLIENT_ID.test(name)), refs = refsOf([...all, ...(clients ?? []).filter(({ id }) => !many.has(id))]);
  return all.map((one) => ({ ...one, ref: refs.get(one.id) ?? "" })).sort((a, b) => a.name.localeCompare(b.name, "es") || Number(a.unsure) - Number(b.unsure) || (a.id < b.id ? -1 : 1));
}
/**
 * The same groups with what is of one client. A row that is also of others goes apart (`shared`): its number is not of
 * this one alone. It is on top, after what cannot wait, when it cannot wait either.
 */
export function onlyOf(groups, id, clients = []) {
  const { keysOf } = whose(groups, clients), own = groups.map((group) => ({ ...group, rows: group.rows.filter((row) => keysOf(row).has(id)) })), alone = (row) => keysOf(row).size === 1;
  const shared = { id: "shared", rows: own.flatMap((group) => group.rows.filter((row) => !alone(row))) }, theirs = own.map((group) => ({ ...group, rows: group.rows.filter(alone) })), top = (group) => group.id === "first";
  return (shared.rows.some(cannotWait) ? [...theirs.filter(top), shared, ...theirs.filter((group) => !top(group))] : [...theirs, shared]).filter((group) => group.rows.length);
}

/**
 * The same lists by client, for the list of Clientes: what Inicio has for this person about each one, in the order of
 * Inicio and with the notices last. A signal of several clients says to each one how many are theirs. A source that only
 * knows the name counts when it is of one client alone.
 * @param {ReturnType<typeof listsOf>} lists
 * @param {{ id: string, name: string, plane?: string | null }[]} clients  the ones of this person
 * @returns {Map<string, { key: string, title: string, label: string, due: string | null, today?: string, late: boolean, urgent: boolean, place: "mine" | "arrived", href: string | null }[]>}  `href`: where it is in the page of the client itself
 */
export function byClient(lists, clients) {
  const out = new Map(), called = (name) => { const same = clients.filter((one) => one.name === name); return same.length === 1 ? same[0].id : null; };
  const idOf = (client) => (!client ? null : client.id ? clients.find((one) => one.id === client.id || one.plane === client.id)?.id : called(client.name));
  const say = (row, place) => {
    const each = row.client ? [idOf(row.client)] : (row.ads ?? []).map((ad) => idOf(ad.client));
    for (const id of new Set(each)) if (id) out.set(id, [...(out.get(id) ?? []), { key: row.key, title: row.client ? row.title : t[row.source](each.filter((one) => one === id).length, row.short), label: row.label ?? t.sources[row.source], due: row.due, today: row.today, late: row.urgency === "late", urgent: row.urgent, place, href: row.inClient ?? null }]);
  };
  for (const { rows } of lists.mine) for (const row of rows) say(row, "mine");
  for (const row of lists.arrived) say(row, "arrived");
  return out;
}
/** The names that two clients of this person have, when something in Inicio says only the name: it is of one of them, and nobody knows of which. */
export const unclear = (lists, clients) => new Set([...lists.mine.flatMap(({ rows }) => rows), ...lists.arrived].flatMap(ownersOf).filter(({ id, name }) => !id && clients.filter((one) => one.name === name).length > 1).map(({ name }) => name));

/** A conversation that somebody has to say whose it is: where the old address `/next/#por-clasificar` leads. */
export const toClassify = (row) => row.kind === "decision" && (row.source === "reception" || row.from === "reception");
/** How many things wait for this person. */
export const countOf = (lists) => lists.mine.reduce((sum, group) => sum + group.rows.length, 0);
/** How many clients there are in what the registry answers: what was archived is in no list. */
export const activeIn = (rows) => rows.filter((one) => one.state === "active").length;
/** The address of a page this person has, from what the server wrote in this one. `permissions` is where an owner gives themselves one: their own page of Administración. Nobody else can, and has none. */
export const pageOf = ({ catalogue = [], person, can }, id) => {
  const mine = id === "permissions", href = catalogue.flatMap((group) => group.items).find((item) => item.id === (mine ? "administration" : id))?.href;
  if (!mine || !href) return href;
  return can?.includes("own_permissions") ? href + (person?.id ? `?abre=${person.id}` : "") : null;
};
/** The rows of a view one after the other, as the arrows walk them. */
export const flat = (lists, view) => (view === "mine" ? lists.mine.flatMap((group) => group.rows) : lists[view]);

/** The row the focus goes to when `key` leaves: the next one, the one before if it was the last, or null. */
export function nextTo(rows, key) {
  const at = rows.findIndex((one) => one.key === key);
  return at < 0 ? null : (rows[at + 1] ?? rows[at - 1] ?? null)?.key ?? null;
}

export { planeLink };
