// OikSys frame v1 · Bandeja (#1237, first cut): what is waiting for the person, from the sources Inicio already
// reads. It parses nothing itself: each source arrives as the block of its own model (receptionBlock or inboxBlock
// and notificationsBlock of day-model.js, noticesBlock of notices-model.js, the agents' notices of
// /agent-notices.js), and this file only decides what a row says, which rows wait for the person and in what order.
// No DOM here.
import { displayDate, displayRelativeDate } from "../../display-dates.js";
import { TRAY_ALL_QUERY } from "./pages.js";

// A source is asked alone and is in one of these states: { kind: "loading" }, { kind: "ready", … } (its block),
// { kind: "denied" } (the person may not read it, or the installation does not have it),
// { kind: "link", need } (the account has no Plane link: plane-link.js) or { kind: "down" } (it did not answer).
export const SOURCES = ["reception", "pieces", "agents", "notices"];
// The sections of «Todo», in the order shown, with their place in the address and the sources each one holds.
export const SECTIONS = [
  { id: "reception", anchor: "ha-entrado", sources: ["reception"] },
  { id: "pieces", anchor: "en-mis-piezas", sources: ["pieces"] },
  { id: "notices", anchor: "avisos", sources: ["agents", "notices"] },
];

// The two views live in the address: none is «Para mí», `?ver=todo` is «Todo». Anything else is «Para mí».
export const trayView = (search) => (new URLSearchParams(search).get("ver") === "todo" ? "all" : "mine");
export const trayAddress = (view) => (view === "all" ? TRAY_ALL_QUERY : "");

/**
 * What a failed read means for its source. 403 withholds the data; so does 404 for a source that an installation
 * may not have (`absent`: the agents' notices). `need` is what planeLinkNeeded said of the error, or null.
 */
export function sourceFailure(error, need = null, { absent = false } = {}) {
  if (error?.status === 403 || (absent && error?.status === 404)) return { kind: "denied" };
  return need ? { kind: "link", need } : { kind: "down" };
}

// The agents' notices as a source: the validated list of /agent-notices.js (parseAgentNotices), newest first.
export const agentsBlock = (notices) => ({ kind: "ready", items: [...notices].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)) });
// The notices of the departments in Bandeja: Inicio's, without the one that counts what has come in, because here
// that is the section «Ha entrado» itself (and its link is a place of Inicio).
export const trayNotices = (block) => (block.kind === "ready" ? { ...block, tiles: block.tiles.filter((tile) => tile.key !== "inbox") } : block);

// A page of «Ha entrado» after the first: the conversations add up, and the total and the cursor are the newest.
export const receptionWithOlder = (block, older) => ({ ...older, items: [...block.items, ...older.items] });

const ready = (source) => (source?.kind === "ready" ? source : null);
const base = { text: "", meta: "", place: "", when: null, href: null, action: "", out: false, unread: false, id: null };

/** The rows of «Ha entrado»: every conversation still to be sorted. All of them wait for a person. */
export function receptionRows(block, labels) {
  return block.items.map((item) => ({ ...base, source: "reception", mark: item.channel, title: item.title, text: item.summary, meta: item.from,
    place: item.place, when: item.when, href: item.href, action: item.local ? labels.decide : labels.take, out: !item.local }));
}

/** The rows of «En mis tareas»: the person's notifications in Plane, as Inicio words them. The unread ones wait. */
export function piecesRows(block, labels) {
  return block.groups.flatMap((group) => group.items).map((item) => ({ ...base, source: "pieces", mark: labels.marks.piece,
    title: `${item.who} ${item.verb} ${item.piece}${item.to}`.replace(/\s+/g, " ").trim(), meta: item.type, place: item.where,
    when: item.when, href: item.href, action: labels.openPiece, unread: item.unread }));
}

/** The rows of the agents' notices. The unread ones wait. */
export function agentRows(block, labels, { now = new Date() } = {}) {
  return block.items.map((item) => ({ ...base, source: "agents", mark: labels.marks.notice, title: item.title, text: item.body, meta: item.agent_name,
    when: { iso: item.created_at, text: displayRelativeDate(item.created_at, { now }), full: displayDate(item.created_at) },
    href: item.link, action: labels.open, unread: !item.read, id: item.id }));
}

// What names a row across redraws, so the focus can return to it: its source and what the source says of the item
// (the notice's id, or its address, moment and words; the sources give no id of their own).
export const rowKey = (row) => [row.source, row.id ?? "", row.href ?? "", row.when?.iso ?? "", row.title].join("|");

// The sources that keep a reading state per person: only their rows can be «read». A read row of theirs has its
// title in the regular weight; an unread one, the mark «Sin leer» and the strong title (as every row of the others).
export const READ_STATE = ["pieces", "agents"];
export const rowRead = (row) => READ_STATE.includes(row.source) && !row.unread;

// How many of the departments' notices are shown in «Para mí» (cc1, 18-11).
export const NOTICES_FIRST = 3;
const time = (row) => { const at = Date.parse(row.when?.iso ?? ""); return Number.isFinite(at) ? at : -Infinity; };
const sectionsWith = (sources, kind) => SECTIONS.filter((section) => section.sources.some((id) => sources[id]?.kind === kind)).map((section) => section.id);

/**
 * «Para mí»: what waits for the person across the sources that could be read. The departments' notices say what
 * waits now and carry no date: they are tiles above the list (Inicio's strip), at most NOTICES_FIRST of them in their
 * order of importance, and the rest are a number (`notices`) that leads to «Todo». The list is everything dated,
 * newest first: the conversations to sort, the unread notifications of the person's pieces and the unread notices
 * of the agents. A source that is not ready adds nothing, and never a zero.
 * @returns {{ tiles: object[], rows: object[], notices: number, more: number | true | null, waiting: { count: number, atLeast: boolean }, down: string[], link: object | null, busy: boolean }}
 *   `waiting`: everything that waits, also beyond what is shown: the notices past the first ones and the conversations
 *   not read yet when their number is known; `atLeast` when it is only known that there are more;
 *   `more`: conversations of «Ha entrado» that wait beyond the ones read (their number, or true when it is not known);
 *   `down`: the sections with a source that did not answer; `link`: what is missing when a source needs the Plane link.
 */
export function mineBlock(sources, labels, { now = new Date() } = {}) {
  const reception = ready(sources.reception), pieces = ready(sources.pieces), agents = ready(sources.agents), notices = ready(sources.notices);
  const dated = [
    ...(reception ? receptionRows(reception, labels) : []),
    ...(pieces ? piecesRows(pieces, labels).filter((row) => row.unread) : []),
    ...(agents ? agentRows(agents, labels, { now }).filter((row) => row.unread) : []),
  ];
  // Array#sort is stable: rows of the same moment, and rows without one (last), keep the order of their source.
  dated.sort((a, b) => time(b) - time(a));
  const left = reception && reception.total != null && reception.total > reception.items.length ? reception.total - reception.items.length : null;
  const standing = notices ? notices.tiles : [];
  const more = left ?? (reception?.next ? true : null);
  return { tiles: standing.slice(0, NOTICES_FIRST), rows: dated, notices: Math.max(0, standing.length - NOTICES_FIRST), more,
    waiting: { count: standing.length + dated.length + (more === true ? 0 : more ?? 0), atLeast: more === true },
    down: sectionsWith(sources, "down"), link: SOURCES.map((id) => sources[id]).find((source) => source?.kind === "link")?.need ?? null,
    busy: SOURCES.some((id) => sources[id]?.kind === "loading") };
}

/**
 * One section of «Todo»: whether it is loading and what its heading counts, or null if a source was not read.
 */
export function sectionState(section, sources) {
  const mine = section.sources.map((id) => sources[id]);
  const counts = mine.map((source, i) => {
    if (source?.kind !== "ready") return null;
    const id = section.sources[i];
    if (id === "reception") return source.total;
    if (id === "pieces") return source.unread;
    if (id === "agents") return source.items.filter((item) => !item.read).length;
    return source.tiles.length;
  });
  return { busy: mine.some((source) => source?.kind === "loading"),
    count: counts.some((count) => count == null) ? null : counts.reduce((sum, count) => sum + count, 0) };
}
