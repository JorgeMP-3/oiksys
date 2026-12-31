// OikSys frame v1 · the question that an agent has prepared, in Inicio: its person sends it, corrects it or throws it away
// (docs/contracts/oiksys-requests-v1.md). No DOM here (tests/requests-send.test.mjs): requests-send-view.js draws it.
//
// While it waits it never changes, so what they have in front is what there is. Sending it is asking it by hand with its
// identifier: the words that go are the ones that this page sends, and the same thing sent twice is sent once.
import { SCHEMA, addressOf, areaOf, halfOf, heard, lacksOf, lineOf, problemOf, readAreasOf, unread, yes } from "./requests.js";
import { clean, visible } from "./typed.js";

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send  rejects when no answer came
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {(id: string, what: "sent" | "thrown" | "already", title?: string) => unknown} o.finished  it leaves the list, because of what they have just done. `title`: what was sent, that may not be what the list said. `already`: it had been sent, and was not thrown away
 * @param {(id: string) => unknown} o.left  it does not wait for them any more: the list is read again
 */
export function createSending({ read, send, drafts, finished, left }) {
  const { tell, subscribe } = heard(), key = (id) => "send:" + id, half = (id) => halfOf(drafts, key(id), "question", "area");
  let now = null, turn = 0;
  const amend = (change) => { now = { ...now, ...change }; tell(); }, inForm = (change) => amend({ form: { ...now.form, ...change } });
  const isOpen = (id) => now?.id === id;
  /** It is out of their reach: of what was read nothing stays, and of the form, only their words if they had changed them. */
  function away(id) {
    const { form, request } = now, writes = form && form.question.trim() && (!request || form.question !== visible(request.question));
    turn++;
    amend({ kind: "gone", request: null, busy: null, problem: null, form: writes ? { ...form, area: null, areas: { kind: "away", list: [] }, busy: false, problem: { kind: "away" } } : null });
    return left(id);
  }
  /** It was sent or thrown away in another place. What is half written stays until they close it. */
  function gone(id) {
    if (now.form) return inForm({ busy: false, problem: { kind: "gone" } });
    amend({ kind: "gone", request: null, busy: null, problem: null });
    return left(id);
  }

  /** Reads it again. With `sure`, what could not be read again does not stay. */
  async function look(sure = false) {
    const { id } = now, own = ++turn, late = () => own !== turn || !isOpen(id);
    try {
      const [body] = await Promise.all([read(addressOf(id)), drafts.load?.()]), request = body?.schema_version === SCHEMA && body.request?.id ? body.request : unread();
      if (late()) return;
      if (request.state !== "prepared") return gone(id);
      const again = now.kind === "gone" && now.form;
      amend({ kind: "ready", request: request.to_send ? request : unread(), ...(again && { form: { ...now.form, area: request.area.id, problem: null } }) });
      if (again) return areas();
    } catch (error) {
      if (late()) return;
      if ([403, 404].includes(error?.status)) return away(id);
      if (!now.form && (!now.request || sure)) amend({ kind: "down", request: null });
    }
  }
  function open(id) {
    if (!isOpen(id)) { now = { id, kind: "loading", request: null, form: null, busy: null, problem: null }; look(); }
    return now;
  }
  const leave = () => { now = null; turn++; };

  /** Asks it, with these words and to this area. Gives what went wrong, or null. */
  async function put(id, { client, about }, question, area) {
    // With the words of the agent again, the portal has to know that nothing of theirs is over them.
    await drafts.ready?.(key(id));
    const answer = await send(addressOf(id), { client_id: client.id, area, question, about }, "PUT").catch(() => null);
    if (!yes(answer)) return problemOf(answer);
    drafts.set(key(id), null);
    if (isOpen(id)) amend({ busy: null, form: null });
    finished(id, "sent", lineOf(question));
    return null;
  }
  /** The words that they have in front: theirs, if they have changed the ones of their agent, in this page or in another one. `area`: also to whom, that is seen where it is chosen. */
  function front() {
    const { id, request } = now, kept = half(id), own = kept?.question.trim() ? kept : null, question = own?.question ?? request.question;
    return { question, mine: Boolean(own) && clean(question) !== clean(visible(request.question)), area: Boolean(own) && own.area !== request.area.id };
  }
  /** What they have in front, as it is. */
  async function submitAsIs() {
    if (!now?.request || now.busy || now.form) return;
    const { id, request } = now, { question, mine, area } = front(), words = mine ? clean(question) : request.question;
    // What cannot go like that is said where it is written.
    if (area || lacksOf(words, request.area.id)) return change();
    amend({ busy: "sending", problem: null });
    const kind = await put(id, request, words, request.area.id);
    if (!kind || !isOpen(id)) return;
    // Other words with that identifier: it was sent from somewhere else.
    if (["gone", "different"].includes(kind)) return gone(id);
    // They have written others in another page: they are read, and they are in front.
    if (kind === "corrected") await drafts.load?.().catch(() => {});
    if (kind === "area") await look();
    if (isOpen(id) && now.kind === "ready") amend({ busy: null, problem: kind === "area" ? null : kind });
  }
  async function discard() {
    if (!now?.request || now.busy) return;
    const { id } = now;
    amend({ busy: "discarding", problem: null });
    // Sent from somewhere else meanwhile, it is not thrown away: somebody may be answering it. The portal looks, when it erases it.
    const answer = await send(addressOf(id), { state: "prepared" }, "DELETE").catch(() => null), kind = yes(answer) ? null : problemOf(answer);
    if (!kind || kind === "sent") { drafts.set(key(id), null); if (isOpen(id)) amend({ busy: null }); return finished(id, kind ? "already" : "thrown"); }
    if (kind === "gone") return isOpen(id) ? gone(id) : left(id);
    if (isOpen(id)) amend({ busy: null, problem: kind === "unknown" ? "unsure" : kind === "denied" ? kind : "notThrown" });
  }

  // ── Changing it before it goes ──
  /** The words of the agent again. Theirs are at hand until they write others or leave it. */
  function restore() { if (!now?.request || now.busy) return; const back = drafts.get(key(now.id)); drafts.set(key(now.id), null); amend({ problem: null, back }); }
  function mineAgain() { if (!now?.back || now.busy) return; drafts.set(key(now.id), now.back); amend({ problem: null, back: null }); }
  const keep = () => { const { question, area } = now.form, { request } = now; drafts.set(key(now.id), request && question === visible(request.question) && area === request.area.id ? null : JSON.stringify({ question, area: area ?? "" })); };
  function change() {
    if (!now?.request || now.busy) return;
    const { question, area } = half(now.id) ?? { question: visible(now.request.question), area: now.request.area.id };
    amend({ problem: null, form: { question, area: area || null, areas: { kind: "loading", list: [] }, busy: false, problem: null } });
    return areas();
  }
  async function areas() {
    const { id, request } = now, mine = () => isOpen(id) && now.form;
    inForm({ areas: { kind: "loading", list: [] } });
    try {
      const list = await readAreasOf(read, request.client.id);
      if (mine()) inForm({ areas: { kind: "ready", list }, area: areaOf(list, now.form.area) });
    } catch (error) { if (mine()) inForm({ areas: { kind: "down", list: [] }, ...([403, 404].includes(error?.status) ? { problem: { kind: error.status === 404 ? "gone" : "denied" } } : {}) }); }
  }
  function type(changed) {
    if (!now?.form || now.form.busy) return;
    const { problem } = now.form, said = problem && !["unknown", "denied", "gone", "away"].includes(problem.kind);
    now = { ...now, back: null, form: { ...now.form, ...changed, ...(said ? { problem: null } : {}) } };
    keep();
    if (said || "area" in changed) tell();
  }
  function close() {
    if (!now?.form || now.form.busy) return;
    const { id, form: { problem } } = now;
    amend({ form: null });
    if (problem?.kind === "away") return left(id);
    if (["gone", "denied"].includes(problem?.kind)) { drafts.set(key(id), null); amend({ kind: "gone", request: null }); left(id); }
  }
  async function submit() {
    if (!now?.form || !now.request || now.form.busy) return;
    const { id, request, form } = now, question = clean(form.question), lacks = lacksOf(question, form.area);
    if (lacks) return inForm({ problem: lacks });
    keep();
    inForm({ busy: true, problem: null });
    const kind = await put(id, request, question, form.area);
    if (!kind || !isOpen(id) || !now.form) return;
    inForm({ busy: false, problem: { kind: kind === "different" ? "gone" : kind } });
    if (kind === "corrected") return drafts.load?.().catch(() => {});
    // Whether it is that they do not see that client any more, only the question says.
    if (["gone", "denied"].includes(kind)) return look();
    if (kind === "area") { await areas(); if (isOpen(id) && now.form?.area === form.area) inForm({ area: null }); }
  }

  return { open, leave, look, send: submitAsIs, discard, change, areas, type, close, submit, restore, mineAgain, front, subscribe,
    state: () => now, half: (id) => Boolean(half(id)), unkept: (id) => Boolean(drafts.failed?.(key(id))), keep: (id) => drafts.again?.(key(id)), writing: (id) => isOpen(id) && Boolean(now.form) };
}
