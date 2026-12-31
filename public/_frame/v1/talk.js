// OikSys frame v1 · what is said between who asked and who answers, before the answer is approved (docs/contracts/oiksys-requests-v1.md,
// «The conversation»). No DOM here (tests/talk-state.test.mjs): talk-view.js draws it, inside the question that is open (requests.js).
//
// What their agent prepared is in the box where they write, and nobody else has it: it goes when they press «Enviar», with the words
// that are there. What is half written stays in this tab until the server has said that it keeps it.
import { clean, visible } from "./typed.js";

export const MAX_MESSAGE = 1000;
/** The last thing that was said, or null when there is only the question. What goes is said to what was in front. */
export const lastOf = (request) => request?.messages?.at(-1) ?? null;
export const lastId = (request) => lastOf(request)?.id ?? null;
/** What was in front where they pressed: the last message, what was in the box, and what their agent had prepared, in it or beside it. */
export const drawnOf = (now) => ({ last: lastId(now?.request), id: now?.box?.id ?? null, ready: now?.box?.ready?.id ?? null });

/** How somebody is called there: by their first name, or by all of it when somebody else in it has the same one. */
export function callOf(person, others, nobody) {
  const name = person?.display_name?.trim(), first = (whole) => whole?.trim().split(/\s+/)[0] ?? "";
  if (!name) return nobody;
  return others.some((one) => one?.display_name && one.id !== person.id && first(one.display_name) === first(name)) ? name : first(name);
}
/**
 * Where a question is for this person, from what the server says of it (`turn`) and from who they are. It is one that has been read
 * whole, or a line of a list, that only has the last message.
 * @returns {{ asks: boolean, mine: boolean, keep: boolean, other: object | null, face: object | null, last: object | null, theirs: boolean }}
 *   `asks`: they asked it. `mine`: it is their turn. `keep`: what is left is to keep what was agreed. `other`: with whom they speak,
 *   or null when nobody of the area has said anything, or a list does not say who. `face`: the one that goes beside it, that is of
 *   whoever asked while there is no other. `theirs`: the last thing was said by the other side
 */
export function whereOf(request, me) {
  const { asked_by: by, turn, messages, draft, may, can_answer: people } = request, asks = by?.id === me, said = messages ?? [request.last].filter(Boolean), last = said.at(-1) ?? null;
  const area = said.filter((one) => one.by.id !== by?.id).at(-1)?.by ?? (people?.length === 1 ? people[0] : null);
  // In a list there is no draft nor what may be done with it: it says that there is one, and whether they can take it further.
  const keep = !asks && (messages ? Boolean(draft) && Object.values(may?.approve ?? {}).includes(true) && (turn === "area" || !last || Date.parse(request.drafted_at) > Date.parse(last.at)) : request.state === "drafted" && Boolean(request.your_turn) && !request.prepared_message);
  return { asks, keep, mine: keep || (turn === "asker" ? asks : turn === "area" && !asks), other: asks ? area : by ?? null, face: (asks && area) || (by ?? null), last, theirs: Boolean(last) && (last.by.id === by?.id) !== asks };
}

/**
 * The box of the question that is open. The state is of whoever opens it.
 * @param {object} o
 * @param {() => object | null} o.now  the question that is open: `{ id, request, box, busy, form }`
 * @param {(change: object) => void} o.amend
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send  rejects when no answer came
 * @param {(id: string, step: string) => string} o.addressOf
 * @param {(answer: object | null) => string} o.problemOf
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {(request: object, change: object) => void} o.show  what the server gave after something of this person
 * @param {(kind: string) => Promise<void>} o.look  reads it again, because of a refusal
 * @param {(id: string, what: "said" | "seen", request?: object) => unknown} o.done
 * @param {(id: string, answer: object | null) => unknown} o.refused  what is not of the box
 */
export function createTalk({ now, amend, send, addressOf, problemOf, drafts, show, look, done, refused, uuid = () => crypto.randomUUID() }) {
  const key = (id) => "say:" + id, inBox = (change) => amend({ box: { ...now().box, ...change } });
  const half = (id) => { try { const one = JSON.parse(drafts.get(key(id)) ?? "null"); return typeof one?.text === "string" && one.text.trim() ? { id: typeof one.id === "string" ? one.id : null, text: one.text } : null; } catch { return null; } };

  /** The box with what there is now. What they have written stays, whatever their agent has prepared since: that waits beside it. */
  function boxOf(request, before = null) {
    const ready = request.prepared_message ?? null, sent = (one) => request.messages?.find(({ id }) => id === one?.id);
    let own = before?.typed ? { id: before.id, text: before.text } : before ? null : half(request.id), problem = before?.problem ?? null;
    // Its answer was lost, and it did arrive: the same words are not there to be sent again.
    if (sent(own)) { own = sent(own).text === clean(own.text) ? null : { id: null, text: own.text }; if (!own) { drafts.set(key(request.id), null); problem = null; } }
    // What was in the box is not what their agent has prepared now: it is said, because it changed under their eyes.
    if (before && !before.typed && ready && before.id !== ready.id && before.id) problem = { kind: "another" };
    const text = own?.text ?? visible(ready?.text ?? "");
    return { id: own ? own.id : ready?.id ?? null, text, typed: Boolean(own), open: Boolean(before?.open || own || ready), edit: Boolean(own || (before?.edit && before.id === ready?.id)), problem, ready, beside: Boolean(own && ready && own.id !== ready.id) };
  }
  const keep = ({ id, text, ready }) => drafts.set(key(now().id), !text.trim() || (ready && id === ready.id && text === visible(ready.text)) ? null : JSON.stringify({ id, text }));
  const ready = () => Boolean(now()?.request && now().box) && !now().busy && !now().form;

  function open() { if (ready()) inBox({ open: true }); }
  /** What their agent prepared is read as it will go. To change its words, the box where they are written opens. */
  function edit() { if (ready() && now().box.ready) inBox({ edit: true }); }
  function type(text) {
    if (!ready()) return;
    const { box } = now(), problem = ["noMessage", "longMessage", "invalid"].includes(box.problem?.kind) ? null : box.problem, next = { ...box, id: box.id ?? uuid(), text, typed: true, edit: true, problem };
    keep(next);
    // From the first letter they are theirs, and the box says it.
    amend({ box: next }, problem === box.problem && box.typed);
  }
  /** What their agent prepared takes the place of what they were writing. */
  function use() {
    if (!ready() || !now().box.ready) return;
    const { box } = now();
    drafts.set(key(now().id), null);
    inBox({ id: box.ready.id, text: visible(box.ready.text), typed: false, edit: false, beside: false, problem: null });
  }
  // What they are writing is theirs, and it is drawn once: only what their agent prepared can be another one under their eyes.
  const drawnNow = ({ last, id }) => last === lastId(now().request) && (now().box.typed || id === now().box.id);

  /** `drawn`: what they had in front where they pressed. If it is not what is there now, nothing goes: the page has just changed. */
  async function say(drawn = drawnOf(now())) {
    if (!ready() || !drawnNow(drawn)) return;
    const { id, box } = now(), text = clean(box.text), lacks = !text ? "noMessage" : text.length > MAX_MESSAGE ? "longMessage" : null;
    if (lacks) return inBox({ problem: { kind: lacks, over: text.length - MAX_MESSAGE } });
    const message = box.id ?? uuid(), own = { ...box, id: message, problem: null };
    keep(own);
    amend({ busy: "saying", box: own });
    await drafts.ready?.(key(id));
    const answer = await send(addressOf(id, `/messages/${message}`), { text, last: drawn.last }, "PUT").catch(() => null);
    if (answer?.status >= 200 && answer.status < 300) {
      drafts.set(key(id), null);
      if (now()?.id === id) show(answer.body.request, { busy: null, box: null });
      return done(id, "said", answer.body.request);
    }
    if (now()?.id !== id) return;
    const kind = problemOf(answer);
    // They have written others in another page: they are read, and they are in the box.
    if (kind === "corrected") {
      await drafts.load?.().catch(() => {});
      if (now()?.id === id) amend({ busy: null, box: { ...boxOf(now().request), problem: { kind } } });
      return;
    }
    // That identifier is of a message that was sent with other words, or that their agent has taken back: these words are another one.
    if (["different", "taken"].includes(kind)) {
      if (now().box.typed) { const next = { ...now().box, id: uuid() }; keep(next); amend({ box: next }); }
      await look();
      return now()?.id === id && now().box ? amend({ busy: null, box: { ...now().box, problem: { kind: kind === "different" ? "again" : now().box.ready ? "another" : "taken" } } }) : undefined;
    }
    if (kind === "said" || kind === "full") {
      await look();
      return now()?.id === id && now().box ? amend({ busy: null, box: { ...now().box, problem: { kind } } }) : undefined;
    }
    if (["gone", "denied"].includes(kind)) return refused(id, answer);
    amend({ busy: null, box: { ...now().box, problem: { kind } } });
  }
  /** «Visto»: they have read the last thing that was said, and it is the turn of the others. */
  async function seen(drawn = drawnOf(now())) {
    if (!ready() || !drawnNow(drawn) || !now().request.may.seen) return;
    const { id } = now();
    amend({ busy: "seeing", box: { ...now().box, problem: null } });
    const answer = await send(addressOf(id, "/seen"), { last: drawn.last }, "POST").catch(() => null);
    if (answer?.status >= 200 && answer.status < 300) {
      if (now()?.id === id) show(answer.body.request, { busy: null });
      return done(id, "seen", answer.body.request);
    }
    if (now()?.id !== id) return;
    const kind = problemOf(answer);
    if (kind === "said") { await look(); return now()?.id === id && now().box ? amend({ busy: null, box: { ...now().box, problem: { kind } } }) : undefined; }
    if (["gone", "denied"].includes(kind)) return refused(id, answer);
    amend({ busy: null, box: { ...now().box, problem: { kind: kind === "unknown" ? "unsureSeen" : "notSeen" } } });
  }
  /** Throws away what their agent prepared, that nobody else has read. It does not come back: only the one that they had in front. */
  async function drop(drawn = drawnOf(now())) {
    if (!ready() || !now().box.ready) return;
    if (drawn.ready !== now().box.ready.id) return inBox({ problem: { kind: "another" } });
    const { id, box } = now(), message = box.ready.id;
    amend({ busy: "dropping", box: { ...box, problem: null } });
    const answer = await send(addressOf(id, `/messages/${message}`), {}, "DELETE").catch(() => null);
    if (answer?.status >= 200 && answer.status < 300) {
      if (now()?.id !== id) return;
      // What they had changed of it goes with it. What they wrote apart stays.
      const { box: mine } = now(), other = mine.typed && mine.id !== message;
      if (!other) drafts.set(key(id), null);
      return show(answer.body.request, { busy: null, box: other ? mine : { open: true, id: null, text: "", typed: false } });
    }
    if (now()?.id !== id) return;
    const kind = problemOf(answer);
    if (["sent", "gone"].includes(kind)) { await look(); return now()?.id === id && now().box ? amend({ busy: null }) : undefined; }
    amend({ busy: null, box: { ...now().box, problem: { kind: kind === "unknown" ? "unsureDropped" : kind === "denied" ? kind : "notDropped" } } });
  }
  /** The question is answered or out of reach: what they were writing does not go anywhere. */
  function forget() { const { id, box } = now() ?? {}; if (!box) return; drafts.set(key(id), null); inBox({ id: null, text: "", typed: false, open: false, problem: null }); }
  return { boxOf, open, edit, type, use, say, seen, drop, forget, half: (id) => Boolean(half(id)), unkept: () => Boolean(now() && drafts.failed?.(key(now().id))), again: () => drafts.again?.(key(now().id)) };
}
