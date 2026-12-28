// OikSys frame v1 · a question about a client: whoever asks it in the page of that client, and whoever answers it in Inicio
// (docs/contracts/oiksys-requests-v1.md). No DOM here (tests/requests-page.test.mjs): requests-view.js draws it.
//
// Nothing is sent again by itself. The same thing sent twice is kept once, so whoever got no answer presses again without
// fear. What is half written stays in this tab until the server has said that it keeps it.
import { changeProblem } from "./work-actions.js";
import { about, row } from "./home-model.js";
import { MAX_TEXT, MAX_TITLE } from "./clients-context.js";
import Q from "./es-requests.js";

const SCHEMA = "oiksys.requests.v1", ALL = "/api/bff/v1/requests", DAY = 86_400_000;
export const MAX_QUESTION = 1000;
// For how long whoever asked is told that they were answered.
export const TOLD = 7 * DAY;
const addressOf = (id, step = "") => `${ALL}/${encodeURIComponent(id)}${step}`;
const yes = (answer) => answer?.status >= 200 && answer.status < 300;
const unread = () => { throw Object.assign(new Error("requests_invalid"), { status: 502, code: "requests_invalid" }); };
const clean = (value) => value.replaceAll("\r\n", "\n").trim();
/** The question in one line, for where there is only one. */
export const lineOf = (question, most = 140) => { const [first] = question.trim().split("\n"); return first.length > most || first !== question.trim() ? `${first.slice(0, most).replace(/[.…\s]+$/u, "")}…` : first; };
const isRecent = (one, now) => one.answered && now - Date.parse(one.answered.at) < TOLD;

const KINDS = { draft_changed: "draft", context_changed: "context", already_answered: "gone", cannot_be_answered: "area", different_request: "different" };
const problemOf = (answer) => (answer?.status === 400 ? "invalid" : KINDS[answer?.body?.error?.code] ?? changeProblem(answer).kind);

/** What is kept in this tab under a key, if it has the shape it should. */
const halfOf = (drafts, key, ...fields) => { try { const one = JSON.parse(drafts.get(key) ?? "null"); return one && fields.every((name) => typeof one[name] === "string") ? one : null; } catch { return null; } };

/**
 * What Inicio lists: the questions that this person can take further now, and for a week, the answers to theirs.
 * @param {{ me: string, read: (id: string) => boolean, now?: number }} o  `read`: whether they have already read that answer
 */
export function requestRows(body, { me, read, now = Date.now() }) {
  if (body?.schema_version !== SCHEMA || !Array.isArray(body.mine) || !Array.isArray(body.to_answer)) unread();
  const line = (one, said) => ({ title: lineOf(one.question), client: { id: one.client.id, name: one.client.name }, context: `${one.client.name} · ${said}` });
  const waits = body.to_answer.filter((one) => one.your_turn).map((one) => row("requests", one.id, "decision", { label: Q.row.question, icon: "help", waits: true, at: one.drafted_at ?? one.asked_at, actions: ["see"],
    ...line(one, one.state === "drafted" ? Q.row.waits : Q.row.asks(one.asked_by?.display_name || Q.someone)) }));
  const told = body.mine.filter((one) => isRecent(one, now) && one.answered.by?.id !== me).map((one) => row("requests", one.id, "notice", { label: Q.row.answered, icon: "help", at: one.answered.at, unread: !read(one.id), actions: ["see"], ...line(one, Q.row.answers(one.answered.by?.display_name || Q.someone)) }));
  return Object.assign([...waits, ...told], about({ more: body.more_to_answer ? [{ id: "requests" }] : [] }));
}
export const readRequests = async (read, o) => requestRows(await read(ALL), o);

// The answers that this person has read, in this browser: only the identifiers of their questions, and the last ones.
const READ = (me) => `ok:answers-read:${me}`, KEPT = 100;
export const answersRead = (me, store = globalThis.localStorage) => {
  const all = () => { try { const list = JSON.parse(store.getItem(READ(me)) ?? "[]"); return Array.isArray(list) ? list : []; } catch { return []; } };
  return { has: (id) => all().includes(id), add: (id) => { const list = all(); if (list.includes(id)) return false; try { store.setItem(READ(me), JSON.stringify([...list, id].slice(-KEPT))); } catch { /* private mode */ } return true; } };
};

/** What both halves share: who hears of a change, and a state that is replaced and never edited. */
function heard() {
  const listeners = new Set();
  return { tell: () => { for (const one of listeners) one(); }, subscribe: (one) => { listeners.add(one); return () => listeners.delete(one); } };
}

/**
 * The question that is open in Inicio: what it asks, what was already written, the answer and its approval.
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send  rejects when no answer came
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {(id: string, what: "answered" | "drafted") => unknown} o.finished  it leaves the list, because of what they have just done
 * @param {(id: string) => unknown} o.left  it may not wait for them any more: the list is read again
 * @param {(id: string) => unknown} [o.told]  they have read the answer to their question
 */
export function createAnswers({ read, send, drafts, finished, left, told = () => {} }) {
  const { tell, subscribe } = heard(), key = (id) => "request:" + id, half = (id) => halfOf(drafts, key(id), "title", "text");
  let now = null, turn = 0, eyes = null;
  const amend = (change) => { now = { ...now, ...change }; tell(); }, inForm = (change) => amend({ form: { ...now.form, ...change } });
  /** Where the answer goes. With one way, it is that one. With several, whoever approves says it: what they said counts while they have the same in front. */
  function placeOf(request) {
    const { may: { approve }, review, draft } = request;
    if (now.place && now.request?.review?.known === review?.known && now.request?.draft?.id === draft?.id) return now.place;
    return approve.new && !approve.replaces ? { choice: "new", text_id: null } : null;
  }
  const show = (request, change = {}) => { amend({ kind: "ready", request, place: placeOf(request), ...change }); if (request.state === "answered") told(request.id); };
  const requestOf = (body) => (body?.schema_version === SCHEMA && body.request?.id && body.request.may?.approve ? body.request : unread());

  /** Reads it again. With `sure`, what could not be read again does not stay. */
  async function look(sure = false) {
    const { id } = now, own = ++turn, late = () => own !== turn || now?.id !== id;
    try {
      const request = requestOf(await read(addressOf(id)));
      if (!late()) show(request);
    } catch (error) {
      if (late()) return;
      if ([403, 404].includes(error?.status)) { amend({ kind: now.form ? now.kind : "gone", ...(now.form ? { form: { ...now.form, problem: { kind: "gone" } } } : { request: null }) }); return now.form ? undefined : left(id); }
      if (!now.request || sure) amend({ kind: "down", request: null });
    }
  }
  /** The one that is open. It is read when it opens, and not each time it is drawn. */
  function open(id) {
    if (now?.id !== id) { now = { id, kind: "loading", request: null, form: null, place: null, busy: null, problem: null }; look(); }
    return now;
  }
  const leave = () => { now = null; turn++; };

  // ── Writing the answer ──
  function write() {
    const { id, request } = now, { draft, question } = request;
    // The question is the title, when it is as short as one.
    const from = half(id) ?? { title: draft?.title ?? (question.length <= MAX_TITLE && !question.includes("\n") ? question : ""), text: draft?.text ?? "" };
    amend({ form: { title: from.title, text: from.text, problem: null }, problem: null });
  }
  function type(change) {
    if (!now?.form || now.busy) return;
    const { problem } = now.form, form = { ...now.form, ...change };
    drafts.set(key(now.id), JSON.stringify({ title: form.title, text: form.text }));
    // Only what was said of what was written goes with it. That somebody else wrote one stays in front.
    if (problem && !["draft", "unknown", "gone", "denied"].includes(problem.kind)) inForm({ ...change, problem: null }); else now = { ...now, form };
  }
  function close() {
    if (!now?.form || now.busy) return;
    const { id, form: { problem } } = now;
    amend({ form: null });
    if (["gone", "denied"].includes(problem?.kind)) left(id);
  }
  async function draft() {
    if (!now?.form || now.busy) return;
    const { id, request, form } = now, title = clean(form.title), text = clean(form.text);
    const lacks = !title ? "noTitle" : title.length > MAX_TITLE ? "longTitle" : !text ? "noText" : text.length > MAX_TEXT ? "longText" : null;
    if (lacks) return inForm({ problem: { kind: lacks, over: lacks === "longTitle" ? title.length - MAX_TITLE : text.length - MAX_TEXT } });
    amend({ busy: "drafting", form: { ...form, problem: null } });
    const answer = await send(addressOf(id, "/draft"), { draft_id: request.draft?.id ?? null, title, text }, "PUT").catch(() => null);
    if (yes(answer)) {
      drafts.set(key(id), null);
      if (now?.id !== id) return left(id);
      const { request: after } = answer.body, mine = Object.values(after.may.approve).includes(true);
      turn++;
      eyes = mine ? "ok-kept" : null;
      show(after, { busy: null, form: null });
      return mine ? undefined : finished(id, "drafted");
    }
    if (now?.id !== id) return;
    const kind = problemOf(answer);
    amend({ busy: null, form: { ...now.form, problem: { kind } } });
    if (kind === "draft") await look();
  }

  // ── Approving it, and throwing it away ──
  const choose = (choice, text_id = null) => amend({ place: { choice, text_id }, problem: null });
  /** `place`: where it goes. By default, what they have chosen. */
  async function approve(place = now?.place) {
    if (!now?.request || now.busy) return;
    if (!place) return amend({ problem: "choice" });
    const { id, request } = now;
    amend({ busy: place.choice === "still_right" ? place.text_id : "approving", problem: null });
    const answer = await send(addressOf(id, "/approve"), { draft_id: request.draft?.id ?? null, known: request.review.known, choice: place.choice, text_id: place.text_id }, "POST").catch(() => null);
    if (yes(answer)) { drafts.set(key(id), null); if (now?.id === id) amend({ busy: null }); return finished(id, "answered"); }
    return refused(id, answer);
  }
  async function discard() {
    if (!now?.request?.draft || now.busy) return;
    const { id, request } = now;
    amend({ busy: "discarding", problem: null });
    const answer = await send(addressOf(id, "/draft"), { draft_id: request.draft.id }, "DELETE").catch(() => null);
    if (yes(answer)) { if (now?.id === id) { turn++; eyes = "ok-panel-title"; show(answer.body.request, { busy: null }); } return; }
    return refused(id, answer);
  }
  /** What was asked was not done, or nobody knows. When something is different from what they had in front, it is read again. */
  async function refused(id, answer) {
    if (now?.id !== id) return;
    const kind = problemOf(answer);
    amend({ busy: null, problem: kind === "gone" ? null : kind });
    if (kind === "gone") return left(id);
    if (["draft", "context", "denied"].includes(kind)) await look();
  }

  return { open, leave, look, write, type, close, draft, choose, approve, discard, subscribe,
    state: () => now, half: (id) => Boolean(half(id)),
    /** Where the focus goes after what has just been done, once. */
    eyes: () => { const id = eyes; eyes = null; return id; } };
}

/**
 * What this person asks from the page of a client, and what became of it.
 * @param {(action: "asked" | "withdrawn", title: string, client: string) => void} o.done
 * @param {(id: string) => unknown} [o.told]  they have the answer to that question in front
 */
export function createAsking({ read, send, drafts, done, told = () => {}, uuid = () => crypto.randomUUID(), now = Date.now }) {
  const { tell, subscribe } = heard(), key = (client) => "ask:" + client, lists = new Map(), looked = new Map(), reading = new Map(), acts = new Map();
  let form = null, eyes = null;
  const amend = (change) => { form = { ...form, ...change }; tell(); };

  // ── What they have asked ──
  /** Reads what they asked about that client, one round at a time: whoever comes during one gets another. */
  function load(client) {
    const own = reading.get(client);
    if (own) { own.again = true; return own.round; }
    const mine = { again: false, round: null };
    reading.set(client, mine);
    return mine.round = (async () => {
      do {
        mine.again = false;
        try {
          const body = await read(`${ALL}?client=${encodeURIComponent(client)}`);
          if (body?.schema_version !== SCHEMA || !Array.isArray(body.mine)) unread();
          lists.set(client, { kind: "ready", rows: body.mine, more: body.more_mine ?? 0 });
        } catch (error) { lists.set(client, [403, 404].includes(error?.status) ? { kind: "ready", rows: [], more: 0 } : { kind: "down", rows: lists.get(client)?.rows ?? [], more: 0 }); }
      } while (mine.again);
      reading.delete(client);
      tell();
    })();
  }
  /** To be called when the block of a client may say something new: what it knows, and what was asked, are read together. */
  function seen(client, answer) {
    if (!client || looked.get(client) === answer) return;
    looked.set(client, answer);
    if (answer?.kind === "ready") return load(client);
    if (answer?.kind === "denied") { lists.delete(client); tell(); }
  }
  const rowsOf = (client) => lists.get(client)?.rows ?? [];

  // ── Asking ──
  const half = (client) => halfOf(drafts, key(client), "id", "question");
  function ask(client) {
    const kept = half(client);
    form = { client, id: kept?.id ?? uuid(), question: kept?.question ?? "", area: typeof kept?.area === "string" ? kept.area : null, areas: { kind: "loading", list: [] }, busy: false, problem: null };
    tell();
    return readAreas();
  }
  async function readAreas() {
    const { id, client } = form, mine = () => form?.id === id;
    amend({ areas: { kind: "loading", list: [] } });
    try {
      const body = await read(`/api/bff/v1/clients/${encodeURIComponent(client)}/request-areas`);
      if (body?.schema_version !== SCHEMA || !Array.isArray(body.areas)) unread();
      if (mine()) amend({ areas: { kind: "ready", list: body.areas }, area: body.areas.length === 1 ? body.areas[0].id : body.areas.some((one) => one.id === form.area) ? form.area : null });
    } catch (error) { if (mine()) amend({ areas: { kind: "down", list: [] }, ...([403, 404].includes(error?.status) ? { problem: { kind: error.status === 404 ? "gone" : "denied" } } : {}) }); }
  }
  const keep = () => drafts.set(key(form.client), form.question.trim() ? JSON.stringify({ id: form.id, question: form.question, area: form.area }) : null);
  function type(change) {
    if (!form || form.busy) return;
    const said = form.problem && !["different", "unknown", "denied", "gone"].includes(form.problem.kind);
    form = { ...form, ...change, ...(said ? { problem: null } : {}) };
    keep();
    if (said || "area" in change) tell();
  }
  const close = () => { if (form && !form.busy) { form = null; tell(); } };
  async function submit() {
    if (!form || form.busy) return;
    const { client, id, area } = form, question = clean(form.question);
    const lacks = !question ? "noQuestion" : question.length > MAX_QUESTION ? "longQuestion" : !area ? "noArea" : null;
    if (lacks) return amend({ problem: { kind: lacks, over: question.length - MAX_QUESTION } });
    amend({ busy: true, problem: null });
    const answer = await send(addressOf(id), { client_id: client, area, question, about: null }, "PUT").catch(() => null);
    if (yes(answer)) {
      drafts.set(key(client), null);
      form = null;
      const list = lists.get(client);
      if (answer.body?.request) lists.set(client, { kind: "ready", more: list?.more ?? 0, rows: [{ ...answer.body.request, answered: null }, ...rowsOf(client).filter((one) => one.id !== id)] });
      eyes = "ok-q-" + id;
      done("asked", lineOf(question), client);
      tell();
      return load(client);
    }
    const kind = problemOf(answer);
    amend({ busy: false, problem: { kind } });
    // The one of before was kept, whose answer was lost: this one, with other words, is another question.
    if (kind === "different") { amend({ id: uuid() }); keep(); return load(client); }
    if (kind === "area") { amend({ area: null }); return readAreas(); }
  }

  async function withdraw(client, { id, question }) {
    if (acts.get(id) === "busy") return;
    acts.set(id, "busy");
    tell();
    const answer = await send(addressOf(id), {}, "DELETE").catch(() => null), kind = yes(answer) ? null : problemOf(answer);
    if (!kind || kind === "gone") { lists.set(client, { ...lists.get(client), rows: rowsOf(client).filter((one) => one.id !== id) }); acts.delete(id); eyes = "ok-b-context"; done("withdrawn", lineOf(question), client); }
    else acts.set(id, kind === "unknown" ? "unknown" : "down");
    tell();
    return load(client);
  }

  return { seen, load, ask, areas: readAreas, type, close, submit, withdraw, subscribe,
    form: () => form, half: (client) => Boolean(half(client)), busy: (id) => acts.get(id) === "busy", problem: (id) => (acts.get(id) === "busy" ? null : acts.get(id) ?? null),
    /** What they asked about that client: what waits, and what was answered less than a week ago. */
    of(client) {
      const list = lists.get(client);
      return { kind: list?.kind ?? "loading", more: list?.more ?? 0, waiting: rowsOf(client).filter((one) => !one.answered), answered: rowsOf(client).filter((one) => isRecent(one, now())) };
    },
    /** They have those answers in front. */
    told: (ids) => ids.forEach(told),
    eyes: () => { const id = eyes; eyes = null; return id; } };
}
