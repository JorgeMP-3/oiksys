// OikSys frame v1 · «Lo que sabemos» of a client: what somebody is writing, and what became of each save, confirmation and
// deletion (docs/contracts/oiksys-context-v1.md). No DOM here (tests/clients-context.test.mjs): clients-context-view.js
// draws it, and the block itself is kept with the others (clients-state.js).
//
// What is written stays in this tab until the server has said that it keeps it. A page that is loaded again, a network
// that goes and an answer that does not come take none of it. The same words sent twice are kept once, so an answer that
// was lost is asked for again without fear.
import { clean, visible } from "./typed.js";
import { changeProblem } from "./work-actions.js";

const SCHEMA = "oiksys.context.v1";
export const MAX_TITLE = 80, MAX_TEXT = 2000;
const addressOf = (client) => `/api/bff/v1/clients/${encodeURIComponent(client)}/context`;
const yes = (answer) => answer?.status >= 200 && answer.status < 300;
const same = (one, two) => one.title === two.title && one.text === two.text;
/** What the server would keep of it. */
const asKept = ({ title, text }) => ({ title: clean(title), text: clean(text) });
/** What a form has in front of a text that is there: one with characters that are refused now can be corrected. */
const shown = ({ title, text }) => ({ title: visible(title), text: visible(text) });

/** What is known of a client, as its block has it. An answer of another shape could not be read: it is not «nothing». */
export function contextOf(body, client) {
  if (body?.schema_version !== SCHEMA || body.client?.id !== client || !Array.isArray(body.texts)) throw Object.assign(new Error("context_invalid"), { status: 502, code: "context_invalid" });
  return { kind: "ready", texts: body.texts, writes: body.may_write === true, confirms: body.may_confirm === true, deleted: Array.isArray(body.deleted) ? body.deleted : [] };
}
export const readContext = async (read, client) => contextOf(await read(addressOf(client)), client);

/** The day of a moment inside a sentence: «hoy», «ayer», «el 9 de diciembre», and with the year when it is another one. */
export const dayIn = (iso, now, timeZone) => momentOf(iso, now, timeZone).split(" a las ")[0];
/** «hoy a las 21:40», «ayer a las 9:05», «el 22 de diciembre a las 9:12», and with the year when it is another one. */
export function momentOf(iso, now = Date.now(), timeZone) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return "";
  const dayOf = (date) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date), day = dayOf(at), today = dayOf(new Date(now));
  const before = new Date(Date.parse(today + "T12:00:00Z") - 86400_000).toISOString().slice(0, 10);
  const named = day === today ? "hoy" : day === before ? "ayer" : "el " + new Intl.DateTimeFormat("es-ES", { timeZone, day: "numeric", month: "long", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) }).format(at);
  return `${named} a las ${new Intl.DateTimeFormat("es-ES", { timeZone, hour: "2-digit", minute: "2-digit" }).format(at)}`;
}

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send  rejects when no answer came
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts  what is half written, in this tab
 * @param {string} o.me  who this person is
 * @param {{ get: (client: string) => any, put: (client: string, answer: object) => void, again: (client: string) => Promise<unknown>, gone: () => unknown }} o.block
 *   the block of a client: what it says now, what it says from now on, reading it again, and that this person may no longer see it
 * @param {(action: string, title: string, client: string) => void} o.tell  what has just been done
 */
export function createContext({ read, send, drafts, me, block, tell, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set(), known = new Map(), busy = new Map(), problems = new Map(), looked = new Map(), turns = new Map();
  let open = null, eyes = null;
  const set = () => { for (const heard of listeners) heard(); };

  // ── What is half written ──
  // Each client has its own, by the id of the text. `was`: what there was when it was begun. `sent`: what has gone and may be kept.
  const key = (client) => "context:" + client;
  function halves(client) {
    if (!known.has(client)) {
      let kept = [];
      try { kept = JSON.parse(drafts.get(key(client)) ?? "[]"); } catch { /* of another version of this page */ }
      known.set(client, new Map((Array.isArray(kept) ? kept : []).filter((one) => typeof one?.id === "string" && typeof one.text === "string" && typeof one.title === "string").map((one) => [one.id, { was: { title: "", text: "" }, sent: [], version: 0, theirs: null, saving: false, ...one, problem: one.theirs ? { kind: "changed" } : one.sent?.length ? { kind: "unknown" } : null }])));
    }
    return known.get(client);
  }
  const worth = (half) => half.sent.length > 0 || !same(half, half.was);
  function keep(client) {
    const rows = [...halves(client).values()].filter(worth).map(({ id, version, title, text, was, sent, theirs }) => ({ id, version, title, text, was, sent, ...(theirs ? { theirs } : {}), ...(open?.client === client && open.id === id && !open.here ? { open: true } : {}) }));
    drafts.set(key(client), rows.length ? JSON.stringify(rows) : null);
  }
  const amend = (client, id, change) => { const half = halves(client).get(id); if (!half) return; Object.assign(half, change); keep(client); set(); };
  const forget = (client, id) => { halves(client).delete(id); if (open?.client === client && open.id === id) open = null; keep(client); };
  /** Whether something of somebody else is in it, or is beside it. */
  const careful = ({ theirs, came }) => Boolean(theirs || came);
  const mine = (half, text) => text.written_by?.id === me && half.sent.some((one) => same(one, text));

  /** `text`: the one that is changed; without it, a new one, with nothing in it: only who writes knows what people ask. `title`: what they have just pressed that nobody has written. What was left half written goes before them. */
  function write(client, text = null, title = "") {
    const own = halves(client), started = text ? own.get(text.id) : [...own.values()].find((half) => !half.version && !block.get(client)?.texts?.some(({ id }) => id === half.id));
    const now = shown(text ?? { title, text: "" }), half = started ?? { id: text?.id ?? uuid(), version: text?.version ?? 0, ...now, was: now, sent: [], problem: null, theirs: null, saving: false };
    own.set(half.id, half);
    open = { client, id: half.id };
    keep(client);
    compare(client, half);
    set();
  }
  /** The new one that is written in the page itself, and not in a window: it is there from its first letter. `here`: no window opens for it. */
  const newOf = (client) => [...halves(client).values()].find((half) => !half.version && !block.get(client)?.texts?.some(({ id }) => id === half.id)) ?? null;
  function note(client, change) {
    let half = newOf(client);
    if (half?.saving) return;
    if (!half) { const none = { title: "", text: "" }; half = { id: uuid(), version: 0, ...none, was: none, sent: [], problem: null, theirs: null, saving: false }; halves(client).set(half.id, half); }
    Object.assign(half, change);
    if (half.problem && !["changed", "unknown"].includes(half.problem.kind)) half.problem = null;
    if (!worth(half)) halves(client).delete(half.id);
    keep(client);
    set();
  }
  /** Saves it as the one of a window is saved, with no window: what is wrong is said beside it. */
  function noteSave(client, sure, notice) {
    const half = newOf(client);
    if (!half || half.saving) return;
    open = { client, id: half.id, here: true };
    return save(sure, notice);
  }
  /** It goes on where it was: what was half written whose text is gone has only this way. */
  function resume(client, id) { if (!halves(client).has(id)) return; open = { client, id }; keep(client); compare(client, halves(client).get(id)); set(); }
  /** The page has been loaded again with something half written in front. */
  const back = (client) => { const half = [...halves(client).values()].find((one) => one.open); if (half) { delete half.open; resume(client, half.id); } };
  function type(change) {
    const half = open && halves(open.client).get(open.id);
    if (!half || half.saving) return;
    Object.assign(half, change);
    keep(open.client);
    // Only what was said of what was written goes with it. That somebody else changed it stays in front.
    if (half.problem && !["changed", "unknown"].includes(half.problem.kind)) { half.problem = null; set(); }
  }
  function close() {
    if (!open) return;
    const { client, id } = open, half = halves(client).get(id);
    open = null;
    if (half && !half.saving && !worth(half)) halves(client).delete(id);
    keep(client);
    set();
  }

  // ── What there is now ──
  /** Whether nothing newer of that client is known since. */
  const turn = (client) => { const own = (turns.get(client) ?? 0) + 1; turns.set(client, own); return () => turns.get(client) === own; };
  /** Reads it again and leaves it in the block. `texts`, or the `status` of why not. */
  async function look(client) {
    const last = turn(client);
    try {
      const answer = await readContext(read, client);
      if (last()) block.put(client, answer);
      return answer;
    } catch (error) {
      const status = error?.status ?? 0;
      if (status === 403 || status === 404) block.gone();
      else if (block.get(client)?.kind !== "ready") block.again(client);
      return { status };
    }
  }
  /** One text as the server has just said that it is, before all of it is read again. */
  function learn(client, id, text) {
    const answer = block.get(client);
    turn(client);
    if (answer?.kind === "ready") {
      const { texts } = answer, at = texts.findIndex((one) => one.id === id);
      block.put(client, { ...answer, texts: !text ? texts.filter((one) => one.id !== id) : at < 0 ? [...texts, text] : texts.with(at, text) });
    }
    return look(client);
  }
  /** What there is now, beside what is half written of the same text: it is kept already, it is of before, or neither. */
  function compare(client, half) {
    const text = block.get(client)?.texts?.find(({ id }) => id === half.id);
    if (!text || half.saving || text.version === half.version) return;
    const was = shown(text);
    if (same(asKept(half), text)) { const own = mine(half, text); forget(client, half.id); if (own) tell("written", text.title, client); return; }
    // Nothing had been changed here yet: it goes on from what there is now. Those words came by themselves (`came`): nobody may have read them.
    if (same(half, half.was) && !half.sent.length) Object.assign(half, { ...was, version: text.version, was, came: text.written_by?.id !== me });
    else if (mine(half, text)) Object.assign(half, { version: text.version, was, sent: [], problem: null });
    // Nothing of theirs is written over before they have it in front.
    else Object.assign(half, { version: text.version, theirs: text, problem: { kind: "changed" } });
    keep(client);
  }
  /** To be called when the block of a client may say something new. */
  function seen(client) {
    const answer = client && block.get(client);
    if (answer?.kind !== "ready" || looked.get(client) === answer) return;
    looked.set(client, answer);
    for (const half of [...halves(client).values()]) compare(client, half);
    set();
  }

  // ── What is asked of the server ──
  /** Saves a text over the version this person has seen: the `text` as it is now, or the `problem`, with `theirs` when somebody was first. */
  async function put(client, half, what, version = half.version, twice = false) {
    const answer = await send(`${addressOf(client)}/${half.id}`, { version, ...what }, "PUT").catch(() => null);
    if (yes(answer) && answer.body?.text) return { text: answer.body.text };
    const problem = answer?.status === 400 ? { kind: "invalid" } : changeProblem(answer);
    if (problem.kind === "denied") look(client);
    if (!["changed", "gone", "unknown"].includes(problem.kind)) return { problem };
    // What there is now says what became of it.
    const now = await look(client), last = now.texts?.find(({ id }) => id === half.id);
    if (!now.texts) return { problem: now.status === 403 ? { kind: "denied" } : now.status === 404 ? { kind: "hidden" } : problem.kind === "unknown" ? problem : { kind: "unread" } };
    if (last && same(last, what) && last.written_by?.id === me) return { text: last };
    if (last && last.version !== version && !mine(half, last)) return { problem: { kind: "changed" }, theirs: last };
    if (problem.kind === "unknown") return { problem };
    if (!last) return { problem: { kind: "gone" } };
    // The one in the way is this person's own, whose answer was lost: this one goes over it.
    return twice ? { problem: { kind: "unread" } } : put(client, half, what, last.version, true);
  }
  /** `sure`: they may confirm it too, and have asked for both with one press. What somebody else wrote meanwhile stops it: it is saved, and waits. */
  async function save(sure = false, notice) {
    const { client, id } = open ?? {}, half = open && halves(client).get(id), both = sure && Boolean(half) && !careful(half);
    if (!half || half.saving) return;
    const what = asKept(half), lacks = !what.title ? "noTitle" : what.title.length > MAX_TITLE ? "longTitle" : !what.text ? "noText" : what.text.length > MAX_TEXT ? "longText" : null;
    if (lacks) return amend(client, id, { problem: { kind: lacks, over: lacks === "longTitle" ? what.title.length - MAX_TITLE : what.text.length - MAX_TEXT } });
    amend(client, id, { sent: [...half.sent.filter((one) => !same(one, what)), what], saving: true, problem: null });
    const { text, problem, theirs } = await put(client, half, what);
    if (text) {
      forget(client, id);
      const again = learn(client, id, text);
      eyes = "ok-k-" + id;
      // The version that has just been kept, and no other: with one of somebody else over it, the server says no.
      if (both && !text.confirmed && !busy.has(id)) return confirm(client, text, true);
      if (notice) tell("written", "", client, notice);
      else tell("written", text.title, client);
      set();
      return again;
    }
    // A refusal says that it was not kept. Without an answer, nobody knows.
    amend(client, id, { saving: false, problem, ...(problem.kind === "unknown" ? {} : { sent: half.sent.filter((one) => !same(one, what)) }),
      ...(theirs ? { theirs, version: theirs.version } : {}) });
  }
  /** The text was deleted by somebody else: what is written goes as another one. */
  function anew() {
    const { client, id } = open ?? {}, half = open && halves(client).get(id);
    if (!half || half.saving) return;
    halves(client).delete(id);
    const next = { ...half, id: uuid(), version: 0, was: { title: "", text: "" }, sent: [], theirs: null, problem: null };
    halves(client).set(next.id, next);
    open = { client, id: next.id };
    keep(client);
    return save();
  }

  /** Which text it is, as it is in front: the same words can be another version, or be confirmed since. */
  const state = (client, id) => { const text = block.get(client)?.texts?.find((one) => one.id === id); return text ? `${text.version} ${text.confirmed?.at ?? ""}` : null; };
  /** Confirms or deletes a text over the version in front. `is`: whether what there is now is what was asked for. `kept`: it has just been saved with the same press. */
  async function act(action, client, text, [address, method], is, kept = false) {
    const { id, version, title } = text;
    if (busy.has(id)) return;
    busy.set(id, action);
    problems.delete(id);
    set();
    const answer = await send(`${addressOf(client)}/${id}${address}`, { version }, method).catch(() => null);
    const now = yes(answer) ? null : await look(client), done = !now || (now.texts && is(now.texts.find((one) => one.id === id)));
    busy.delete(id);
    if (!done) {
      const { kind } = changeProblem(answer), last = now.texts?.find((one) => one.id === id), other = last && last.version !== version;
      // Somebody else has confirmed the same words meanwhile: the text says who, and there is nothing left to do.
      if (action !== "confirmed" || other || !last?.confirmed) problems.set(id, { client, state: state(client, id), said: { action, kind: kind === "unknown" && other ? "changed" : kind } });
      // It is saved all the same, unless it is not there any more: what was not done is said in the text itself.
      if (kept && (last || !now.texts)) tell("written", title, client);
      return set();
    }
    const again = now ? null : learn(client, id, answer.body?.text ?? null);
    eyes = action === "deleted" ? "ok-b-context" : "ok-k-" + id;
    tell(kept ? "both" : action, title, client);
    set();
    return again;
  }
  const confirm = (client, text, kept) => act("confirmed", client, text, ["/confirm", "POST"], (now) => now?.version === text.version && now.confirmed?.by?.id === me, kept);
  function remove(client, text) {
    return act("deleted", client, text, ["", "DELETE"], (now) => !now).then(() => { if (!block.get(client)?.texts?.some(({ id }) => id === text.id) && open?.id !== text.id) { halves(client).delete(text.id); keep(client); set(); } });
  }

  return {
    write, resume, back, type, close, save, anew, confirm, remove, seen,
    /** The form that is open: whose client, and what is in it. `careful`: with something of somebody else, it is saved without confirming it. */
    form: () => { const half = open && !open.here && halves(open.client).get(open.id); return half ? { ...half, client: open.client, careful: careful(half) } : null; },
    note, noteSave,
    /** What is half written in the page of a client as something new. */
    noted: (client) => { const half = newOf(client); return half ? { ...half } : null; },
    /** What is half written of this client and not in front, by the id of its text. */
    halves: (client) => new Map([...halves(client)].filter(([id, half]) => worth(half) && !(open?.client === client && open.id === id && !open.here))),
    drop: (client, id) => { forget(client, id); set(); },
    busy: (id) => busy.get(id) ?? null,
    /** What was asked of a text and was not done, while that text is still the one it was said of. */
    problem: (id) => { const one = problems.get(id); return one && one.state === state(one.client, id) ? one.said : null; },
    /** Where the focus goes after what has just been done, once: the title of that text, or the one of the block. */
    eyes: () => { const id = eyes; eyes = null; return id; },
    subscribe(heard) { listeners.add(heard); return () => listeners.delete(heard); },
  };
}
