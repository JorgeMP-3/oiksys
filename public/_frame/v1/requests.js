// OikSys frame v1 · a question about a client: whoever asks it in the page of that client, and whoever answers it in Inicio
// (docs/contracts/oiksys-requests-v1.md). No DOM here (tests/requests-page.test.mjs): requests-view.js draws it.
//
// Nothing is sent again by itself. The same thing sent twice is kept once, so whoever got no answer presses again without
// fear. What is half written stays in this tab until the server has said that it keeps it.
import { changeProblem } from "./work-actions.js";
import { about, row } from "./home-model.js";
import { MAX_TEXT, MAX_TITLE } from "./clients-context.js";
import { clean, visible } from "./typed.js";
import { callOf, createTalk, lastId } from "./talk.js";
import Q from "./es-requests.js";
import L from "./es-talk.js";

export const SCHEMA = "oiksys.requests.v1";
const ALL = "/api/bff/v1/requests", DAY = 86_400_000;
export const MAX_QUESTION = 1000;
// For how long whoever asked is told that they were answered.
export const TOLD = 7 * DAY;
export const addressOf = (id, step = "") => `${ALL}/${encodeURIComponent(id)}${step}`;
export const yes = (answer) => answer?.status >= 200 && answer.status < 300;
export const unread = () => { throw Object.assign(new Error("requests_invalid"), { status: 502, code: "requests_invalid" }); };
// «Cómo pagan» names an answer. «Les podemos ofrecer 45 días» would say yes over one that says no: that one keeps its marks.
// Without its accent nobody knows which one it is («Cuando llamen les ofrecemos el 10 %», «Que les decimos que sí»), and with
// more than a thing asked in it («Qué hacemos, les decimos que sí», «Por qué no les llamamos»), neither: the marks stay.
const NAMES = /^(?:(?:a|con|de|desde|en|hacia|hasta|para|por|según|sobre) )?(?:el |la |los |las )?(?:qué|cuál(?:es)?|quién(?:es)?|cómo|cuándo|cuánt[oa]s?|a?dónde)(?!\p{L})/iu;
const MORE = /[,;:]|(?<!\p{L})(?:que|si|sí|no|tal)(?!\p{L})/iu;
/** The title that a question suggests for its answer: what is asked first, without what is said around it. Without that, the whole question when it is as short as a title. */
export function titleOf(question) {
  const all = question.trim(), [, first = ""] = /¿([^¿?\n]+)\?/.exec(all) ?? /^([^.!?¿\n]+)\?/.exec(all) ?? [], asked = first.trim();
  const upper = asked && asked[0].toLocaleUpperCase("es") + asked.slice(1), title = NAMES.test(asked) && !MORE.test(asked) ? upper : asked && `¿${upper}?`;
  if (title && title.length <= MAX_TITLE) return title;
  return all.length <= MAX_TITLE && !all.includes("\n") ? all : "";
}
/** The question in one line, for where there is only one. It is cut at the end of a word, and only if what is left out says something: the last word and its sign do not. */
export const lineOf = (question, most = 140) => {
  const [first] = question.trim().split("\n"), long = first.length > most + 20;
  return long || first !== question.trim() ? `${(long ? first.slice(0, most + 1).replace(/\s+\S*$/u, "").slice(0, most) : first).replace(/[.…\s]+$/u, "")}…` : first;
};
const isRecent = (one, now) => one.answered && now - Date.parse(one.answered.at) < TOLD;

const KINDS = { draft_changed: "draft", context_changed: "context", already_answered: "gone", cannot_be_answered: "area", already_sent: "sent", different_request: "different", different_message: "different", conversation_changed: "said", message_gone: "taken", conversation_full: "full", corrected: "corrected" };
export const problemOf = (answer) => (answer?.status === 400 ? "invalid" : KINDS[answer?.body?.error?.code] ?? changeProblem(answer).kind);

/** What is written of that client, to know whether it is the same: the mark that the server gives (`known`) changes with each message too. */
const textsOf = (request) => JSON.stringify(request?.review?.texts ?? null);
/** What somebody has in front when they approve or throw away: that answer, what is written of that client and the last thing that was said. Only that goes. */
export const frontOf = (request) => ({ draft: request?.draft?.id ?? null, known: request?.review?.known ?? null, texts: textsOf(request), last: lastId(request) });
const same = (a, b) => a.draft === b.draft && a.texts === b.texts && a.last === b.last;
/** Whether two texts say it with the same words, whatever their spaces. */
export const sameWords = (a, b) => clean(a).replace(/\s+/g, " ") === clean(b).replace(/\s+/g, " ");
/** The note that the draft comes from, as it is now, when whoever approves has it in front. */
export const sourceOf = ({ review, draft }) => review?.texts.find(({ id }) => id === draft?.source?.text.id) ?? null;
/**
 * Where an answer goes until somebody says another thing: one more text, that takes nothing from what was written. With the very words
 * of the note that it comes from, that note answers, and it is not written twice. Whoever may not write a new one has to say it.
 */
function usualOf(request) {
  const { may: { approve }, draft } = request, note = approve.still_right ? sourceOf(request) : null;
  if (!approve.new) return null;
  return note && sameWords(note.text, draft.text) ? { choice: "still_right", text_id: note.id } : { choice: "new", text_id: null };
}
const samePlace = (a, b) => a?.choice === b?.choice && a?.text_id === b?.text_id;
/** What is kept in this tab under a key, if it has the shape it should. */
export const halfOf = (drafts, key, ...fields) => { try { const one = JSON.parse(drafts.get(key) ?? "null"); return one && fields.every((name) => typeof one[name] === "string") ? one : null; } catch { return null; } };

/**
 * What Inicio lists: the questions that their agents have prepared and only they can send, what they were asked back, the ones that
 * they can take further now and, for a week, the answers to theirs.
 * @param {{ me: string, read: (id: string) => boolean, held?: () => string | null, now?: number }} o  `read`: whether they have already read that answer.
 *   `held`: the one where they have just said something, that stays while it is open. `kept`: an answer that they have opened since Inicio is open, that stays where it was
 */
export function requestRows(body, { me, read, held = () => null, kept = () => false, now = Date.now() }) {
  if (body?.schema_version !== SCHEMA || !Array.isArray(body.mine) || !Array.isArray(body.to_answer) || !Array.isArray(body.to_send)) unread();
  const line = (one, said) => ({ title: lineOf(one.question), client: { id: one.client.id, name: one.client.name }, context: `${one.client.name} · ${said}` });
  const call = (one, person) => callOf(person, [one.asked_by, one.last?.by, ...(one.can_answer ?? [])], Q.someone);
  const own = body.to_send.map((one) => row("requests", one.id, "decision", { label: Q.row.prepared, icon: "help", waits: true, at: one.asked_at, actions: ["see"], prepared: true, asked: one.question, ...line(one, Q.row.toSend) }));
  const nameOf = (person) => person?.display_name || Q.someone, own_ = { label: L.row.prepared, icon: "help", waits: true, actions: ["see"] };
  // The question is the name of all of it, whoever has the turn, and what is new is said beside it.
  const talks = ({ last, prepared_message: ready }, said, asks = false) => ({ ...own_, ...(ready && !asks ? {} : { label: Q.row.question }), ...(last ? { at: last.at } : {}), context_: said });
  const back = (body.to_reply ?? []).map((one) => { const asks = one.turn === "asker" && one.last, { context_: said, ...rest } = talks(one, asks ? L.row.says(call(one, one.last.by)) : L.row.toSend, asks); return row("requests", one.id, "decision", { at: one.asked_at, ...rest, ...(asks ? { author: nameOf(one.last.by), face: one.last.by } : {}), ...line(one, said) }); });
  const said = (one) => (!one.your_turn ? L.row.them(call(one, one.asked_by)) : one.state === "drafted" ? (one.last ? L.row.keep : Q.row.waits) : one.last && one.last.by.id === one.asked_by?.id ? L.row.says(call(one, one.asked_by)) : one.prepared_message ? L.row.toSend : one.last ? L.row.saw(call(one, one.asked_by)) : Q.row.asks(nameOf(one.asked_by)));
  const waits = body.to_answer.filter((one) => one.your_turn || one.id === held()).map((one) => { const { context_: words, ...rest } = talks(one, said(one), one.turn === "area"); return row("requests", one.id, "decision", { at: one.drafted_at ?? one.asked_at, ...rest, author: nameOf(one.asked_by), face: one.asked_by, ...line(one, words) }); });
  const told = body.mine.filter((one) => isRecent(one, now) && one.answered.by?.id !== me).map((one) => {
    const unread = !one.answered.read && !read(one.id), { by, at } = one.answered;
    // `reply`: what it is called over what waits, until they open it.
    return row("requests", one.id, "notice", { label: Q.row.answered, icon: "help", at, unread, actions: ["see"], face: by, ...(unread || kept(one.id) ? { reply: Q.row.reply(call(one, by)) } : {}), ...line(one, Q.row.answers(by?.display_name || Q.someone)) });
  });
  return Object.assign([...own, ...back, ...waits, ...told], about({ more: body.more_to_answer || body.more_to_send || body.more_to_reply ? [{ id: "requests" }] : [] }));
}
export const readRequests = async (read, o) => requestRows(await read(ALL), o);
/** A question that their agent prepared has in the list the words that would go: theirs, where they have written others over it (unsent.js). An agent has its own without this. */
export const askedAsTheirs = (row, unsent) => (row.prepared ? { ...row, title: lineOf(halfOf(unsent, "send:" + row.id, "question", "area")?.question.trim() || row.asked) } : row);

/** The areas that can answer this person about a client, with their people. */
export async function readAreasOf(read, client) {
  const body = await read(`/api/bff/v1/clients/${encodeURIComponent(client)}/request-areas`);
  return body?.schema_version === SCHEMA && Array.isArray(body.areas) ? body.areas : unread();
}
/** Who it goes to, of the ones there are now. The only one there is, chosen by itself, but never in the place of somebody that they had chosen. */
export const areaOf = (list, chosen) => (list.some((one) => one.id === chosen) ? chosen : list.length === 1 && !chosen ? list[0].id : null);
// What is wrong with a question before it is sent, or null.
export const lacksOf = (question, area) => { const kind = !question ? "noQuestion" : question.length > MAX_QUESTION ? "longQuestion" : !area ? "noArea" : null; return kind && { kind, over: question.length - MAX_QUESTION }; };

// What this person has read of a list, in this browser: only the identifiers, and the last ones.
const KEPT = 100;
export const readHere = (key, store = globalThis.localStorage) => {
  const all = () => { try { const list = JSON.parse(store.getItem(key) ?? "[]"); return Array.isArray(list) ? list : []; } catch { return []; } };
  return { has: (id) => all().includes(id), add: (id) => { const list = all(); if (list.includes(id)) return false; try { store.setItem(key, JSON.stringify([...list, id].slice(-KEPT))); } catch { /* private mode */ } return true; } };
};
/** The answers to their questions. */
export const answersRead = (me, store) => readHere(`ok:answers-read:${me}`, store);
/** They have read one. The server is told too, for their other pages and their agent; if it cannot be, this browser knows. */
export const readAnswer = (me, send) => { const said = new Set(); return (id) => { if (!answersRead(me).add(id) || said.has(id)) return; said.add(id); send(addressOf(id) + "/opened", {}, "POST").catch(() => {}); }; };

/** What both halves share: who hears of a change, and a state that is replaced and never edited. */
export function heard() {
  const listeners = new Set();
  return { tell: () => { for (const one of listeners) one(); }, subscribe: (one) => { listeners.add(one); return () => listeners.delete(one); } };
}

/**
 * The question that is open in Inicio: what it asks, what was already written, the answer and its approval.
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send  rejects when no answer came
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {(id: string, what: "answered" | "drafted" | "said" | "seen") => unknown} o.finished  it leaves the list, because of what they have just done
 * @param {(id: string) => unknown} o.left  it may not wait for them any more: the list is read again
 * @param {(id: string) => unknown} [o.told]  they have read the answer to their question
 * @param {(id: string) => unknown} [o.stays]  they have said something and can still take it further: it is somebody else's turn, and it stays open
 */
export function createAnswers({ read, send, drafts, finished, left, told = () => {}, stays = () => {}, uuid }) {
  const { tell, subscribe } = heard(), key = (id) => "request:" + id, half = (id) => halfOf(drafts, key(id), "title", "text");
  let now = null, turn = 0, eyes = null;
  const amend = (change) => {
    now = { ...now, ...change };
    // A conflict or a missing title needs the whole editor, including the version somebody else wrote.
    if (now.form?.inline && (now.form.problem || now.changed || now.request?.messages?.length)) now.form = { ...now.form, inline: false };
    tell();
  }, inForm = (change) => amend({ form: { ...now.form, ...change } });
  /** Where the answer goes. What somebody said counts while they have the same in front. After that they say it again: what they get is not what comes marked for whoever said nothing. */
  function placeOf(request) {
    const { request: before, place } = now;
    if (place && textsOf(before) === textsOf(request) && before?.draft?.id === request.draft?.id) return place;
    return before && request.may.approve.replaces && !samePlace(place, usualOf(before)) ? null : usualOf(request);
  }
  const show = (request, { box = now.box, ...change } = {}) => { amend({ kind: "ready", request, place: placeOf(request), front: frontOf(request), changed: null, unread: false, had: now.had ?? request.messages?.length ?? 0, box: talk.boxOf(request, box), ...change }); if (request.state === "answered" && !now.form) told(request.id); };
  /** What has been read is not what they had in front, by itself or because the server refused what they pressed: it is said, and nothing is approved or thrown away until they say that they have read it (`accept`). */
  function news(request) {
    const { front, changed } = now, next = frontOf(request), { approve, discard } = request.may, said = front?.last !== next.last;
    if (!front || same(front, next)) return changed ? { problem: null } : {};
    // The notice is above what is new, which is read from its beginning. Behind a form nobody would see it move.
    if (!now.form && !same(frontOf(now.request), next)) eyes = "ok-changed";
    // With nothing to approve nor to throw away, there is nothing to take for what it is not.
    const thrown = front.draft !== null && request.state === "waiting";
    if (!discard && !Object.values(approve).includes(true)) return { problem: thrown ? "dropped" : said ? "said" : null };
    const kind = front.draft === next.draft ? (said && front.texts === next.texts ? "said" : "context") : !next.draft ? "dropped" : front.draft ? "draft" : "written";
    return { front, changed: kind, problem: kind };
  }
  /** While somebody writes, the form stays until they close it. That the question no longer waits is said in it. */
  const writing = (request) => (now.form && (request.state === "answered" || now.form.problem?.kind === "unread") ? { form: { ...now.form, problem: request.state === "answered" ? { kind: "gone" } : null } } : {});
  /** After something of theirs. What they have just said is not news, and what somebody else did meanwhile is. */
  function own(request, change) { now = { ...now, front: now.front && { ...now.front, last: lastId(request) } }; show(request, { problem: null, ...news(request), ...change }); }
  const goesOn = ({ may: { draft, discard, approve } }) => draft || discard || Object.values(approve).includes(true);
  const talk = createTalk({ now: () => now, amend: (change, quiet = false) => { if (quiet) now = { ...now, ...change }; else amend(change); }, send, addressOf, problemOf, drafts, ...(uuid ? { uuid } : {}),
    show: (request, change) => { turn++; own(request, change); },
    look: async () => { await look(); if (now && !now.changed && now.problem === "said") amend({ problem: null }); },
    done: (id, what, request) => { if (what !== "said" || now?.id !== id || !goesOn(request)) return finished(id, what); eyes = "ok-talk-last"; amend({ held: true }); return stays(id); },
    refused: (id, answer) => refused(id, answer) });
  /** The question is out of their reach. Nothing of what was read stays: not who asked, what was said, or the words that the form began with. What they wrote is theirs. */
  function away() {
    const { id, form, box } = now, own = form && { title: form.mine?.title ? form.title : "", text: form.mine?.text ? form.text : "" }, writes = Boolean(own && (own.title.trim() || own.text.trim()));
    turn++;
    amend({ kind: "gone", request: null, place: null, front: null, changed: null, unread: false, busy: null, problem: null,
      form: writes ? { ...form, ...own, changed: false, problem: { kind: "away" } } : null, box: box?.typed ? { ...box, ready: null, beside: false, problem: null } : null });
    if (writes) keep(now.form);
    return left(id);
  }
  /** It is theirs to read again: what they wrote goes on where it was, over what there is now. */
  function back(request) {
    const { form } = now;
    if (now.kind !== "gone" || !form) return {};
    const { title, text } = begins(request);
    return { form: { ...form, title: form.title || title, text: form.text || text, problem: null } };
  }
  const requestOf = (body) => (body?.schema_version === SCHEMA && body.request?.id && body.request.may?.approve ? body.request : unread());

  /** Reads it again. With `sure`, what could not be read again does not stay. `after`: what changes with it, when it is read because of a refusal. */
  async function look(sure = false, after = {}) {
    const { id } = now, own = ++turn, late = () => own !== turn || now?.id !== id;
    try {
      // What they have half written of it comes with it, from whatever page it was.
      const [body] = await Promise.all([read(addressOf(id)), drafts.load?.()]), request = requestOf(body);
      if (!late()) show(request, { ...after, ...news(request), ...back(request), ...writing(request) });
    } catch (error) {
      if (late()) return;
      if ([403, 404].includes(error?.status)) return away();
      if (now.form && sure) return amend({ unread: true, form: { ...now.form, problem: now.form.problem ?? { kind: "unread" } } });
      if (!now.form && (!now.request || sure)) amend({ kind: "down", request: null });
    }
  }
  /** The one that is open. It is read when it opens, and not each time it is drawn. */
  function open(id) {
    if (now?.id !== id) { now = { id, kind: "loading", request: null, form: null, box: null, had: null, held: false, place: null, busy: null, problem: null, front: null, changed: null, unread: false }; look(); }
    return now;
  }
  /** One that stayed only because it was open goes from the list when they leave it. */
  const leave = () => { const { id, held } = now ?? {}; now = null; turn++; if (held) left(id); };
  /** They have read what is there now, when it is what was drawn where they pressed. */
  function accept(drawn = frontOf(now?.request)) {
    const there = frontOf(now?.request);
    if (!now?.request || !same(drawn, there)) return;
    // In the form, what they have read is the answer of somebody else: theirs may take its place now.
    if (now.form?.changed) { const form = { ...now.form, base: there.draft, changed: false, problem: null }; keep(form); eyes = "ok-answer"; amend({ form }); return; }
    // The button that they pressed goes. They go on in what they have just read, and not from the beginning of the page.
    if (now.changed && !now.form) { eyes = now.request.draft ? "ok-kept" : lastId(now.request) ? "ok-talk-last" : "ok-panel-title"; amend({ changed: null, problem: null, front: there }); }
  }
  /** Whether what was drawn where they pressed is still what is there. The drawing waits while something is pressed, so the page may know more than they have seen. */
  const current = (drawn) => Boolean(now?.request) && !now.busy && !now.changed && same(drawn, now.front);

  // ── Writing the answer ──
  // `base`: the answer that there was when they began, which is the one that theirs may replace.
  // `mine`: which of the two they have touched. The other one says what was read.
  const keep = ({ title, text, base, mine }) => drafts.set(key(now.id), JSON.stringify({ title, text, base, mine }));
  const begins = ({ draft, question }, said = null) => ({ title: visible(draft?.title ?? said?.title ?? titleOf(question)), text: visible(draft?.text ?? said?.text ?? "") });
  /** `said`: what they start from, when there is nothing yet: the reply that answers it. */
  function write(drawn = now?.front, said = null, inline = false) {
    if (!current(drawn)) return;
    const { id, request } = now, start = begins(request, said), own = half(id), mine = own ? own.mine ?? { title: true, text: true } : {}, from = own ?? { ...start, base: request.draft?.id };
    amend({ form: { title: mine.title || from.title ? from.title : start.title, text: mine.text || from.text ? from.text : start.text, base: from.base ?? null, mine, changed: false, problem: null, ...(inline ? { inline } : {}) }, problem: null });
  }
  /** Somebody wrote another one since they began. It is said with what it says, and theirs does not take its place before they say that they have read it (`accept`). One that is not there any more is replaced by nothing. */
  function theirs() {
    const changed = Boolean(now.request.draft);
    inForm({ changed, problem: { kind: changed ? "draft" : "dropped" }, ...(changed ? {} : { base: null }) });
  }
  function type(change) {
    if (!now?.form || now.busy) return;
    const { problem } = now.form, mine = { ...now.form.mine, ...Object.fromEntries(Object.keys(change).map((name) => [name, true])) }, form = { ...now.form, ...change, mine };
    keep(form);
    // Only what was said of what was written goes with it. That somebody else wrote one stays in front.
    if (problem && !["draft", "unknown", "gone", "away", "denied"].includes(problem.kind)) inForm({ ...change, mine, problem: null }); else now = { ...now, form };
  }
  function close() {
    if (!now?.form || now.busy) return;
    const { id, form: { problem }, unread, changed } = now;
    // What changed behind the form is said above, where nobody would look by themselves.
    if (changed) eyes = "ok-changed";
    amend({ form: null, ...(unread ? { kind: "down", request: null } : {}) });
    if (unread || ["gone", "away", "denied"].includes(problem?.kind)) left(id);
  }
  async function draft() {
    if (!now?.form || !now.request || now.busy || now.form.changed) return;
    const { id, request, form } = now, title = clean(form.title), text = clean(form.text);
    const lacks = !title ? "noTitle" : title.length > MAX_TITLE ? "longTitle" : !text ? "noText" : text.length > MAX_TEXT ? "longText" : null;
    if (lacks) return inForm({ problem: { kind: lacks, over: lacks === "longTitle" ? title.length - MAX_TITLE : text.length - MAX_TEXT } });
    const there = request.draft;
    if (there && there.id !== form.base && !(there.title === title && there.text === text)) return theirs();
    amend({ busy: "drafting", form: { ...form, problem: null } });
    const answer = await send(addressOf(id, "/draft"), { draft_id: there?.id ?? null, title, text }, "PUT").catch(() => null);
    if (yes(answer)) {
      drafts.set(key(id), null);
      if (now?.id !== id) return left(id);
      const { request: after } = answer.body, mine = Object.values(after.may.approve).includes(true);
      turn++;
      eyes = mine ? "ok-kept" : null;
      show(after, { busy: null, form: null, problem: null });
      return mine ? undefined : finished(id, "drafted");
    }
    if (now?.id !== id) return;
    const kind = problemOf(answer);
    // It is under way until it has been read again: over the words of before, saying that there are others would be false.
    if (kind === "draft") await look();
    // Whether it can still be read, only the question says.
    if (["gone", "denied"].includes(kind)) await look(answer?.status === 404);
    if (now?.id !== id || !now.request) return;
    if (now.form && kind !== "draft") inForm({ problem: { kind } }); else if (now.form && now.form.problem?.kind !== "gone") theirs();
    amend({ busy: null });
  }

  // ── Approving it, and throwing it away ──
  // `drawn`: what they had in front where they pressed (`front`). If it is not what is there now, nothing is sent: the page says it.
  const choose = (choice, text_id = null, drawn = now?.front) => { if (current(drawn)) amend({ place: { choice, text_id }, problem: null }); };
  /** `place`: where it goes. By default, what they have chosen. */
  async function approve(place = now?.place, drawn = now?.front) {
    // What they have half written is another answer: this one is not kept over it until they have said what becomes of theirs.
    if (!current(drawn) || drawn.draft && place?.choice !== "still_right" && half(now.id)) return;
    if (!place) return amend({ problem: "choice" });
    const { id } = now;
    amend({ busy: place.choice === "still_right" ? place.text_id : "approving", problem: null });
    await drafts.ready?.(key(id));
    const answer = await send(addressOf(id, "/approve"), { draft_id: drawn.draft, known: drawn.known, choice: place.choice, text_id: place.text_id }, "POST").catch(() => null);
    if (yes(answer)) { drafts.set(key(id), null); if (now?.id === id) amend({ busy: null }); return finished(id, "answered"); }
    // They have half written another one in another page: it is read, and it is over this one.
    if (problemOf(answer) === "corrected") await drafts.load?.().catch(() => {});
    return refused(id, answer);
  }
  async function discard(drawn = now?.front) {
    if (!current(drawn) || !drawn.draft) return;
    const { id } = now;
    amend({ busy: "discarding", problem: null });
    const answer = await send(addressOf(id, "/draft"), { draft_id: drawn.draft }, "DELETE").catch(() => null);
    if (yes(answer)) { if (now?.id === id) { turn++; eyes = "ok-panel-title"; show(answer.body.request, { busy: null }); } return; }
    return refused(id, answer);
  }
  /** What was asked was not done, or nobody knows. When something is different from what they had in front, it is read again. */
  async function refused(id, answer) {
    if (now?.id !== id) return;
    const kind = problemOf(answer);
    if (kind === "gone") { if (answer.status === 404) await look(true, { busy: null, problem: null }); if (now?.id !== id || now.kind === "gone") return; amend({ busy: null, problem: null }); return left(id); }
    // It is under way until it has been read again: over the words of before, saying that there are others would be false.
    if (["draft", "context", "said", "denied"].includes(kind)) await look(false, { busy: null, problem: kind });
    if (now?.id !== id) return;
    if (now.busy) amend({ busy: null, problem: now.problem ?? kind }); else if (kind === "denied" && !now.changed) amend({ problem: kind });
  }

  /** What they had half written goes, and what is there is what they decide about. */
  function drop() { if (now?.request && !now.busy && !now.form) { drafts.set(key(now.id), null); amend({ problem: null }); } }

  return { open, leave, look, accept, write, type, close, draft, drop, choose, approve, discard, talk, subscribe,
    state: () => now, half, unkept: (id) => Boolean(drafts.failed?.(key(id))), keep: (id) => drafts.again?.(key(id)), writing: (id) => now?.id === id && Boolean(now.form || now.box?.typed && now.box.text.trim()),
    /** The one where they have just said something, while it is open. */
    held: () => (now?.held ? now.id : null),
    /** Where the focus goes after what has just been done, once. */
    eyes: () => { const id = eyes; eyes = null; return id; } };
}

/**
 * What this person asks from the page of a client, and what became of it.
 * @param {(action: "asked" | "withdrawn" | "answered" | "said" | "seen" | "drafted" | "approved", title: string, client: string) => void} o.done
 * @param {object} [o.unsent]  where what they write in a conversation is until they send it (unsent.js). Without it, with the rest of their drafts
 * @param {(id: string) => unknown} [o.told]  they have the answer to that question in front
 * @param {(client: string) => unknown} [o.known]  reads again what is known of that client
 */
export function createAsking({ read, send, drafts, unsent = null, done, told = () => {}, known = () => {}, uuid = () => crypto.randomUUID(), now = Date.now }) {
  const { tell, subscribe } = heard(), key = (client) => "ask:" + client, lists = new Map(), looked = new Map(), reading = new Map(), acts = new Map();
  let form = null, eyes = null;
  const amend = (change) => { form = { ...form, ...change }; tell(); };

  // ── What they have asked ──
  /**
   * Reads what they asked about that client, one round at a time: whoever comes during one gets another. `quiet`: by itself, a
   * while later. Then what could not be read again stays as it was, and one that does not wait any more goes when what answers
   * it is there (`known`, which reads both).
   */
  function load(client, quiet = false) {
    const own = reading.get(client);
    if (own) { own.again = true; own.quiet &&= quiet; return own.round; }
    const mine = { again: false, quiet, round: null };
    reading.set(client, mine);
    return mine.round = (async () => {
      let over = false;
      do {
        mine.again = false;
        const list = await read(`${ALL}?client=${encodeURIComponent(client)}`).then((body) => (body?.schema_version === SCHEMA && Array.isArray(body.mine) ? { kind: "ready", rows: body.mine, more: body.more_mine ?? 0, theirs: body.to_answer ?? [] } : unread()))
          .catch((error) => ([403, 404].includes(error?.status) ? { kind: "ready", rows: [], more: 0, theirs: [] } : mine.quiet ? null : { kind: "down", rows: rowsOf(client), more: 0, theirs: theirsOf(client) }));
        if (mine.quiet && list && rowsOf(client).some((one) => !one.answered && !list.rows.some(({ id, answered }) => id === one.id && !answered))) over = true; else if (list) lists.set(client, list);
      } while (mine.again);
      reading.delete(client);
      first(client);
      tell();
      // The one that is open is not in the list any more: whether they may still read it, only the question says.
      const { id, request } = answers.state() ?? {};
      if (where === client && request && lists.get(client)?.kind === "ready" && ![...rowsOf(client), ...theirsOf(client)].some((one) => one.id === id)) answers.look();
      if (over) await known(client);
    })();
  }
  // Whether there is somebody else who can answer about each client: `false` when there is nobody, and nothing while nobody knows.
  const others = new Map();
  /** It is said where they would press, before they write anything. While there is somebody, the form reads who they are. */
  async function meet(client) {
    if (others.get(client)) return;
    const list = await areasOf(client).catch(() => null);
    if (list) { others.set(client, list.length > 0); tell(); }
  }
  /** To be called when the block of a client may say something new: what it knows, and what was asked, are read together. */
  function seen(client, answer, company = false) {
    if (office && (office !== client || !company) && where === office) shut();
    office = company ? client : null;
    if (client !== front) {
      front = client;
      // Nobody has closed it: the client may be out of their reach, or be back. What is being written about it is read again, and says which.
      if (where && (client === where ? answers.state()?.kind === "gone" : !client && answers.state())) answers.look(true);
      if (form && (client === form.client ? form.areas.kind === "down" : !client)) readAreas();
    }
    if (where && client && where !== client) shut();
    if (!client || looked.get(client) === answer) return;
    looked.set(client, answer);
    if (answer?.kind === "ready") return Promise.all([load(client), meet(client)]);
    if (answer?.kind === "denied") { lists.delete(client); if (where === client) answers.look(true); tell(); }
  }
  let front = null, office = null;
  const rowsOf = (client) => lists.get(client)?.rows ?? [], theirsOf = (client) => lists.get(client)?.theirs ?? [];

  // ── One of them, open in its place: what was said, and what comes next ──
  let where = null;
  const answers = createAnswers({ read, send, drafts: unsent ?? drafts, told, uuid,
    finished(id, what) {
      const client = where, title = lineOf(answers.state()?.request?.question ?? "");
      // What was said stays in front, where it was written.
      if (!["said", "seen"].includes(what)) shut();
      done(what === "answered" ? "approved" : what, title, client);
      return Promise.all([load(client), what === "answered" && known(client)]);
    }, left: () => where && load(where), stays: () => load(where) });
  answers.subscribe(() => {
    const state = answers.state(), request = state?.request;
    // The usual answer editor starts in the page for a fresh question. An existing draft always opens for review.
    if (office && where === office && request?.client?.id === office && request.may.draft && request.state === "waiting" && !request.messages?.length &&
      !state.form && !state.changed && !state.busy && questions(office).some(one => one.id === request.id)) return answers.write(state.front, null, true);
    tell();
  });
  function shut() { const { id } = answers.state() ?? {}; answers.leave(); where = null; return id; }
  // Which client was looked at already: what they close stays closed.
  const met = new Set();
  /** Opens one, or closes it when it is the one that is open. `writes`: with the box to write open. */
  function show(client, id, writes = false) {
    met.add(client);
    if (shut() !== id) { where = client; writes_ = writes ? id : null; answers.open(id); }
    tell();
  }
  let writes_ = null;
  answers.subscribe(() => { if (writes_ && answers.state()?.id === writes_ && answers.state().request) { writes_ = null; answers.talk.open(); } });
  const talked = (one) => Boolean(one.last || one.prepared_message);
  // Only actual questions from somebody else. An unsent question from this person's agent is in to_send, never to_answer.
  const questions = (client) => client === office ? theirsOf(client).filter(one => one.your_turn && !talked(one)) : [];
  /** The first one that waits for them is open when they arrive. */
  function first(client) {
    if (where || !lists.get(client) || client !== front) return;
    const [question] = questions(client);
    if (!question && met.has(client)) return;
    met.add(client);
    const one = question ?? talksOf(client).find((one) => one.your_turn);
    if (one) { where = client; answers.open(one.id); }
  }
  const talksOf = (client) => [...rowsOf(client).filter((one) => !one.answered && talked(one)), ...theirsOf(client).filter(talked)].sort((a, b) => Number(Boolean(b.your_turn)) - Number(Boolean(a.your_turn)));
  /** «Visto» without opening it: of the last thing that was said, that is in front. If it is not the last one any more, it opens instead. */
  async function saw(client, { id, question, last }) {
    if (acts.get(id) === "seen" || !last) return;
    acts.set(id, "seen");
    tell();
    const now = await read(addressOf(id)).then((body) => body?.request?.messages?.at(-1) ?? null, () => undefined), there = now && now.at === last.at && now.text === last.text && now.by.id === last.by.id;
    const answer = there ? await send(addressOf(id, "/seen"), { last: now.id }, "POST").catch(() => null) : null, kind = yes(answer) ? null : now === undefined ? "notSeen" : !there ? "said" : problemOf(answer);
    if (!kind || ["said", "gone"].includes(kind)) acts.delete(id); else acts.set(id, kind === "unknown" ? "unsureSeen" : "notSeen");
    if (!kind) done("seen", lineOf(question), client); else if (kind === "said" && answers.state()?.id !== id) show(client, id);
    tell();
    return load(client);
  }

  // ── What was said before something was kept ──
  const past = new Map();
  async function recall(id, again = false) {
    if (past.has(id) && !again) return;
    past.set(id, { kind: "loading" });
    tell();
    past.set(id, await read(addressOf(id)).then((body) => (body?.request?.id === id ? { kind: "ready", request: body.request } : unread())).catch(() => ({ kind: "down" })));
    tell();
  }

  // ── Asking ──
  const half = (client) => halfOf(drafts, key(client), "id", "question");
  function ask(client, words = "") {
    const kept = half(client);
    form = { client, id: kept?.id ?? uuid(), question: kept?.question ?? words, area: typeof kept?.area === "string" ? kept.area : null, areas: { kind: "loading", list: [] }, busy: false, problem: null };
    if (words && !kept) keep();
    tell();
    return readAreas();
  }
  // The reading of who can answer that is under way, or the last one.
  let whom = null;
  const areasOf = (client) => readAreasOf(read, client);
  const readAreas = () => (whom = areasNow());
  async function areasNow() {
    const { id, client } = form, mine = () => form?.id === id;
    amend({ areas: { kind: "loading", list: [] } });
    try {
      const list = await areasOf(client);
      others.set(client, list.length > 0);
      if (mine()) amend({ areas: { kind: "ready", list }, area: areaOf(list, form.area) });
    } catch (error) { if (mine()) amend({ areas: { kind: "down", list: [] }, ...([403, 404].includes(error?.status) ? { problem: { kind: error.status === 404 ? "gone" : "denied" } } : {}) }); }
  }
  const keep = () => drafts.set(key(form.client), form.question.trim() ? JSON.stringify({ id: form.id, question: form.question, area: form.area }) : null);
  function type(change) {
    if (!form || form.busy) return;
    const said = form.problem && !["different", "withdrawn", "unknown", "denied", "gone"].includes(form.problem.kind);
    form = { ...form, ...change, ...(said ? { problem: null } : {}) };
    keep();
    if (said || "area" in change) tell();
  }
  const close = () => { if (form && !form.busy) { form = null; tell(); } };
  async function submit() {
    if (!form || form.busy) return;
    const early = form, asked = clean(form.question);
    // Pressed before the names are there: they are waited for. The only one there is, is chosen by itself, and among several they choose.
    if (asked && form.areas.kind !== "ready" && lacksOf(asked, form.area)?.kind === "noArea") {
      amend({ busy: true, problem: null });
      await (early.areas.kind === "loading" ? whom : readAreas());
      if (form?.id !== early.id) return;
      amend({ busy: false });
      if (form.areas.kind !== "ready") return;
    }
    const { client, id, area } = form, question = clean(form.question), lacks = lacksOf(question, area);
    if (lacks) return amend({ problem: lacks });
    amend({ busy: true, problem: null });
    const answer = await send(addressOf(id), { client_id: client, area, question, about: null }, "PUT").catch(() => null);
    if (yes(answer)) {
      drafts.set(key(client), null);
      form = null;
      const list = lists.get(client), there = answer.body?.request?.state === "answered";
      // It had arrived before, and somebody has answered it: that is what they get to know.
      if (there) { await Promise.all([known(client), load(client)]); eyes = "ok-b-context"; done("answered", lineOf(question), client); return tell(); }
      if (answer.body?.request) lists.set(client, { kind: "ready", more: list?.more ?? 0, theirs: list?.theirs ?? [], rows: [{ ...answer.body.request, answered: null }, ...rowsOf(client).filter((one) => one.id !== id)] });
      eyes = "ok-q-" + id;
      done("asked", lineOf(question), client);
      tell();
      return load(client);
    }
    const kind = problemOf(answer);
    // Not found is the client, or this same question: it did arrive, and it was withdrawn since. Who can answer about that client says which.
    if (kind === "gone") { amend({ id: uuid() }); keep(); await readAreas(); return amend({ busy: false, problem: form.problem ?? { kind: form.areas.kind === "ready" ? "withdrawn" : "down" } }); }
    amend({ busy: false, problem: { kind } });
    // The one of before was kept, whose answer was lost: this one, with other words, is another question.
    if (kind === "different") { amend({ id: uuid() }); keep(); return load(client); }
    // Whoever they had chosen goes from the list, and nobody takes that place by themselves.
    if (kind === "area") { await readAreas(); return form?.id === id && form.area === area ? amend({ area: null }) : undefined; }
  }

  async function withdraw(client, { id, question }) {
    if (acts.get(id) === "busy") return;
    acts.set(id, "busy");
    tell();
    // Somebody may have answered since the page was read. Then nothing is withdrawn: what they asked for is there, and they get to know.
    const state = await read(addressOf(id)).then((body) => body?.request?.state, (error) => (error?.status === 404 ? "gone" : null));
    if (state === "answered") {
      await Promise.all([known(client), load(client)]);
      acts.delete(id);
      eyes = "ok-b-context";
      done("answered", lineOf(question), client);
      return tell();
    }
    const answer = state ? await send(addressOf(id), {}, "DELETE").catch(() => null) : { status: 0 };
    let kind = yes(answer) ? null : problemOf(answer);
    // Not found is the client, or this same question, that was withdrawn from another place. Who can answer about that client says which.
    const reach = kind === "gone" ? await areasOf(client).then(() => "there", (error) => ([403, 404].includes(error?.status) ? "away" : "unknown")) : "there";
    // Out of their reach, it is still there: nothing is said of the question, and the page says what became of the client.
    if (reach === "away") { if (answers.state()?.id === id) shut(); acts.delete(id); tell(); return Promise.all([known(client), load(client)]); }
    if (reach === "unknown") kind = "unknown";
    if ((!kind || kind === "gone") && answers.state()?.id === id) shut();
    if (!kind || kind === "gone") { lists.set(client, { ...lists.get(client), rows: rowsOf(client).filter((one) => one.id !== id) }); acts.delete(id); eyes = "ok-b-context"; done("withdrawn", lineOf(question), client); }
    else acts.set(id, kind === "unknown" ? "unknown" : "down");
    tell();
    // An answer that came between both is not lost with the question: it is among what is known.
    return Promise.all([known(client), load(client)]);
  }

  return { seen, load, ask, answers, questions, show, saw, recall, recalled: (id) => past.get(id), areas: readAreas, type, close, submit, withdraw, subscribe,
    /** A while later, with the page still open: whether somebody has answered what waits. Without anything that waits, nothing is read. */
    again: (client) => { if (answers.state()?.request && !answers.state().busy) answers.look(); return rowsOf(client).some((one) => !one.answered) || theirsOf(client).length ? load(client, true) : undefined; },
    /** Nobody else can answer about that client now. Until it is known, it is not said. */
    alone: (client) => others.get(client) === false,
    form: () => form, half: (client) => Boolean(half(client)), busy: (id) => (["busy", "seen"].includes(acts.get(id)) ? acts.get(id) : false), problem: (id) => (["busy", "seen"].includes(acts.get(id)) ? null : acts.get(id) ?? null),
    /** Activity of the readers of this client, from the questions the page already reads. */
    forReaders: (client) => lists.get(client)?.kind === "ready" ? [...rowsOf(client), ...theirsOf(client)].filter((one) => one.client?.id === client) : [],
    /** What they asked about that client: what waits, and what was answered less than a week ago. */
    of(client) {
      const list = lists.get(client);
      const open = where === client ? answers.state()?.id : null, all = rowsOf(client).filter((one) => !one.answered), talks = talksOf(client), opened = all.find((one) => one.id === open && !talked(one));
      // One of theirs that nobody has answered is open to add something to it: it is with the ones that are talked about while it is.
      if (opened) talks.push(opened);
      return { kind: list?.kind ?? "loading", more: list?.more ?? 0, open, talks,
        // Answered or out of reach while they were writing in it: it stays until they close it.
        lost: open && answers.writing(open) && ![...talks, ...questions(client)].some(({ id }) => id === open) ? open : null, waiting: all.filter((one) => !talks.includes(one)), answered: rowsOf(client).filter((one) => isRecent(one, now())) };
    },
    /** They have those answers in front. */
    told: (ids) => ids.forEach(told),
    eyes: () => { const id = eyes; eyes = null; return id; } };
}
