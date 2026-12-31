// OikSys frame v1 · what the agent of this person proposes to be known of a client (docs/contracts/oiksys-proposed-texts-v1.md): what waits, what they
// correct of it, and what became of each yes. No DOM here (tests/proposed-texts-page.test.mjs): proposed-texts-view.js draws it.
//
// There is one yes for each. The next one opens by itself, and until it has been in front for a moment nothing decides about it: ten presses are not ten yes.
import { createDecisions } from "./decisions.js";
import PRIVATE from "./es-private-words.js";
import { clean } from "./typed.js";

const SCHEMA = "oiksys.proposed-texts.v1", MAX_TITLE = 80, MAX_TEXT = 2000, MAX_BY = 80;
/** What it takes to see that the words are others. A press that comes before is not for them. */
export const READING = 900;
export const addressOf = (client, id = "", act = "") => `/api/bff/v1/clients/${encodeURIComponent(client)}/proposed-texts${id && "/" + encodeURIComponent(id)}${act}`;

/** What waits of a client, as the server gives it. An answer of another shape could not be read: it is not «nothing». */
export function proposedOf(body, client) {
  if (body?.schema_version !== SCHEMA || body.client?.id !== client || !Array.isArray(body.waiting) || !Array.isArray(body.missing)) throw Object.assign(new Error("proposed_invalid"), { status: 502 });
  // What contradicts something that is known already goes before the rest.
  const waiting = [...body.waiting.filter(({ over }) => over), ...body.waiting.filter(({ over }) => !over)];
  return { kind: "ready", waiting, missing: body.missing, keeps: body.may_keep === true, confirms: body.confirms === true, readers: Number.isInteger(body.readers) ? body.readers : null,
    ...(body.whole_team === true ? { wholeTeam: true } : {}) };
}

/** What a person looks at twice before everybody reads it: a telephone or an address, which go in the card of the client, or words that are often about somebody's own life. */
export function doubtOf({ title, text }) {
  const all = `${title}\n${text}`;
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(all) || /(?:\+|\b)\d(?:[\s.-]?\d){8,}\b/.test(all)) return "reach";
  return PRIVATE.test(all.normalize("NFC").toLowerCase()) ? "private" : null;
}

// What the server says when it does not do it, as a page says it.
function problemOf(answer) {
  const status = answer?.status ?? 0, code = answer?.body?.error?.code;
  if (!status || status >= 500) return "unknown";
  if (status === 409) return code === "context_changed" ? "changed" : "elsewhere";
  return { 400: "invalid", 401: "session", 403: "denied", 404: "gone" }[status] ?? "down";
}

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send  rejects when no answer came
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts  what is half corrected, in this tab
 * @param {(client: string, text: { title: string } | null) => void} o.kept  one is known of that client from now on
 * @param {(client: string) => void} [o.stale]  what the page has of what is known of that client is not what there is
 * @param {() => unknown} [o.ready]  what a sending needs, before anything can be decided
 */
export function createProposed({ read, send, drafts, kept, stale = () => {}, ready, now = Date.now, ...timing }) {
  const listeners = new Set(), all = new Map(), turns = new Map(), edits = new Map(), visits = new Map();
  const tell = () => { for (const heard of listeners) heard(); };
  let chosen = null, front = {}, eyes = null;
  const decisions = createDecisions({ run, ready, ...timing });
  const going = (id) => ["held", "sending"].includes(decisions.of(id)?.kind);

  // ── What waits ──
  async function look(client) {
    const turn = (turns.get(client) ?? 0) + 1;
    turns.set(client, turn);
    if (!all.has(client)) all.set(client, { kind: "loading" });
    const answer = await read(addressOf(client)).then((body) => proposedOf(body, client)).catch(({ status }) => ({ kind: status === 403 || status === 404 ? "none" : "down" }));
    if (turns.get(client) !== turn) return;
    // What was in front stays there while it cannot be read again.
    if (answer.kind !== "down" || all.get(client).kind !== "ready") all.set(client, answer);
    else if (all.get(client).wholeTeam) all.set(client, { ...all.get(client), wholeTeam: false });
    if (answer.kind === "ready") visit(client, answer.waiting);
    if (front.client === client) face(client);
    tell();
  }
  /** Every one of this visit, in the place where it was seen first. One that was decided somewhere else goes. */
  function visit(client, waiting) {
    const before = visits.get(client) ?? [], now = new Map(waiting.map((one) => [one.id, one]));
    visits.set(client, [...before.filter(({ id, is }) => is || now.has(id)).map((one) => (one.is ? one : now.get(one.id))), ...waiting.filter(({ id }) => !before.some((one) => one.id === id))]);
  }
  const ofClient = (client) => all.get(client) ?? { kind: "loading" };
  const find = (client, id) => ofClient(client).waiting?.find((one) => one.id === id) ?? null;
  /** The one that is open: the one that was chosen, or the first that nobody has decided about. The one that is being read stays, whatever comes back meanwhile. */
  function openOf(client) {
    const free = (ofClient(client).waiting ?? []).filter(({ id }) => !going(id)), is = (wanted) => free.find(({ id }) => id === wanted);
    return (is(chosen) ?? (front.client === client ? is(front.id) : null) ?? free[0])?.id ?? null;
  }
  /** What is in front from now on. With another version of what it would replace, it is another thing to read. Nobody reads it before it is drawn: `at` is from then. */
  function face(client) {
    const id = openOf(client), over = find(client, id)?.over?.version;
    if (front.client !== client || front.id !== id || front.over !== over) front = { client, id, over, at: null };
  }

  // ── What is corrected ──
  const keyOf = (client) => "proposed:" + client;
  function editOf(client) {
    if (!edits.has(client)) {
      let own = null;
      try { own = JSON.parse(drafts.get(keyOf(client)) ?? "null"); } catch { /* of another version of this page */ }
      edits.set(client, ["id", "title", "text", "by", "on"].every((field) => typeof own?.[field] === "string") ? own : null);
    }
    return edits.get(client);
  }
  function setEdit(client, own) { edits.set(client, own); drafts.set(keyOf(client), own && JSON.stringify({ ...own, problem: undefined })); }
  const shownOf = (one) => ({ id: one.id, title: one.title, text: one.text, by: one.said?.by ?? "", on: one.said?.on ?? "" });

  // ── What is decided ──
  /** What would be kept: what is in the form, or what was proposed. `problem`: why it cannot be. */
  function wordsOf(client, one) {
    const own = editOf(client), from = own?.id === one.id ? own : shownOf(one), title = clean(from.title), text = clean(from.text), by = clean(from.by);
    const problem = !title ? "noTitle" : title.length > MAX_TITLE ? "longTitle" : !text ? "noText" : text.length > MAX_TEXT ? "longText" : by.length > MAX_BY ? "longBy" : null;
    return { problem, body: { title, text, said_by: by || null, said_on: from.on || null, over: one.over?.version ?? null } };
  }
  function decide(client, id, make) {
    const one = find(client, id);
    if (!one || !decisions.can() || front.client !== client || front.id !== id || front.at === null || now() - front.at < READING) return false;
    const made = make(one);
    if (!made) return false;
    chosen = null;
    decisions.hold({ key: id, client, over: Boolean(one.over), ...made });
    face(client);
    eyes = front.id;
    tell();
    return true;
  }
  async function run({ key: id, client, act, body, title, corrected }) {
    // Whoever has left the page meanwhile had decided it too: the browser ends the sending.
    const answer = await send(addressOf(client, id, act === "keep" ? "/keep" : ""), body, act === "keep" ? "POST" : "DELETE", { keepalive: true }).catch(() => null);
    if (answer?.status !== 200) {
      const kind = problemOf(answer);
      // What there is now says what became of it, and what the text that it would replace says.
      if (["changed", "elsewhere", "gone", "denied"].includes(kind)) await look(client);
      if (kind === "changed") stale(client);
      return { ok: false, problem: { kind } };
    }
    const state = ofClient(client);
    visits.set(client, (visits.get(client) ?? []).map((one) => (one.id !== id ? one : act === "discard" ? { ...one, is: "thrown" } : { ...one, title: body.title, text: body.text, is: corrected ? "corrected" : "kept" })));
    if (editOf(client)?.id === id) setEdit(client, null);
    if (state.waiting) all.set(client, { ...state, waiting: state.waiting.filter((one) => one.id !== id) });
    if (act === "keep") kept(client, answer.body?.text ?? { title });
    look(client);
    return { ok: true };
  }
  decisions.subscribe(() => { if (front.client) face(front.client); tell(); });

  return {
    subscribe(one) { listeners.add(one); return () => listeners.delete(one); },
    tell,
    /** To be called when a client is opened, and when what is known of it changes. */
    seen: (client) => { if (!client) return; face(client); if (!all.has(client)) look(client); },
    again: (client) => (client ? look(client) : undefined),
    of: ofClient, open: openOf, edit: editOf, doing: (id) => decisions.of(id),
    /** To be called with what has just been drawn large, or with nothing. Whoever comes back to it reads it again. */
    drawn(id = null) { if (!id) front.at = null; else if (front.id === id) front.at ??= now(); },
    choose(client, id) { chosen = id; eyes = id; face(client); tell(); },
    correct(client, id) { const one = find(client, id); if (!one || going(id)) return; chosen = eyes = id; face(client); if (editOf(client)?.id !== id) setEdit(client, shownOf(one)); tell(); },
    type(client, change) {
      const own = editOf(client);
      if (!own) return;
      setEdit(client, { ...own, ...change, problem: null });
      // What is said of the words goes with them. Nothing else is drawn while somebody writes.
      if (own.problem || doubtOf(own) !== doubtOf(editOf(client))) tell();
    },
    leave(client) { const id = editOf(client)?.id; setEdit(client, null); eyes = id ?? null; tell(); },
    keep: (client, id) => decide(client, id, (one) => {
      const { problem, body } = wordsOf(client, one);
      if (!problem) return { act: "keep", title: body.title, body, corrected: body.title !== clean(one.title) || body.text !== clean(one.text) };
      setEdit(client, { ...shownOf(one), ...editOf(client), id, problem });
      eyes = id;
      tell();
      return null;
    }),
    discard: (client, id) => decide(client, id, ({ title, over }) => ({ act: "discard", title, body: over ? { over: over.version } : {} })),
    undo() { const one = decisions.undo(); if (!one) return false; chosen = eyes = one.key; face(one.client); tell(); return true; },
    /** Every one of this visit in its place, with what became of it: `going` (and `act`), `kept`, `corrected` or `thrown`. One that waits has none. */
    all: (client) => (visits.get(client) ?? []).map((one) => (going(one.id) ? { ...one, is: "going", act: decisions.of(one.id).act } : one)),
    /** One that was thrown away is written by hand again: the server has no words of it any more. */
    back(client, id) { visits.set(client, (visits.get(client) ?? []).filter((one) => one.id !== id || one.is !== "thrown")); tell(); },
    flush: decisions.flush, decisions,
    /** The one that has just opened or changed its form, once: the eyes go there. */
    eyes: () => { const id = eyes; eyes = null; return id; },
  };
}
