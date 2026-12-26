// OikSys frame v1 · what Ayuda remembers of the problems people tell (docs/contracts/oiksys-problems-v1.md): the list, the
// open one, what is being answered and the form. No DOM (tests/problems-state.test.mjs): problems-view.js subscribes.
//
// Nothing is sent again by itself. What is written stays, with the identifier of its send, until the server says yes: so
// pressing again never tells the same thing twice, and what somebody else wrote meanwhile is seen before answering.
import { API, joined, oneLine, titleProblem, UUID, written } from "./problems-model.js";

const EMPTY = { text: "", picture: null };
/** Why it was not kept, from the status and the code of the answer; without an answer, nobody knows. */
export function whyNot(answer) {
  const code = answer?.body?.error?.code, kinds = { changed: "changed", already_sent: "arrived", picture_invalid: "picture", too_large: "large", too_many: "many", result_unknown: "unknown" };
  return { kind: !answer ? "unknown" : kinds[code] ?? { 403: "denied", 404: "gone", 413: "large", 429: "many" }[answer.status] ?? "failed", who: answer?.body?.error?.by ?? "" };
}

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  @param {(url: string, body: object) => Promise<{ status: number, body: any }>} o.send
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts  in this tab, until it is sent
 * @param {(id: string | null) => void} o.show  opens one of them, or the list
 * @param {string} o.me  @param {{ page: string | null, device: string | null }} [o.from]  what is sent besides, as it is read
 * @param {(file: Blob) => Promise<{ png: string, src: string, width: number, height: number }>} [o.draw]  a picture, drawn again (problems-picture.js)
 */
export function createProblems({ read, send, drafts, show, me, from = { page: null, device: null }, draw, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set();
  let state = { list: { kind: "loading", items: [], next: null, pages: 1, counts: null, trial: false }, item: null, reply: null, form: null, busy: null, problem: null, done: null }, run = 0, line = Promise.resolve();
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const inTurn = (work) => (line = line.then(work, work));

  // ── What is half written ──
  // What is written while one is on its way, after closing it, is another one: no answer of the first touches it.
  const going = new Set(), onTheWay = async (id, work) => { going.add(id); const answer = await work.catch(() => null); going.delete(id); return answer; };
  // The picture goes apart: where the browser has no room for it, the words are kept all the same.
  const recall = (key) => { try { const own = JSON.parse(drafts.get(key)), picture = JSON.parse(drafts.get(key + ":picture")); return own && { ...own, picture }; } catch { return null; } };
  function keep(key, own) {
    const { picture, ...words } = own ?? {};
    drafts.set(key, own && (picture || Object.entries(words).some(([name, value]) => ["title", "text"].includes(name) && value)) ? JSON.stringify(words) : null);
    drafts.set(key + ":picture", picture ? JSON.stringify(picture) : null);
  }

  // ── The list ──
  /** As many pages as there are in view, so that reading again takes none away. */
  async function inView() {
    let page, items = [], left = state.list.pages;
    do { page = await read(API + (page ? `?cursor=${encodeURIComponent(page.next)}` : "")); items = joined(items, page.items); } while (page.next && --left > 0);
    return { items, next: page.next, counts: page.counts, trial: page.trial === true };
  }
  const load = ({ quiet = false } = {}) => inTurn(async () => {
    if (!quiet && state.list.kind === "down") set({ list: { ...state.list, kind: "loading" } });
    try { set({ list: { ...state.list, kind: "ready", part: false, ...await inView() } }); }
    catch (error) { if (!quiet || error?.status === 403) set({ list: { ...state.list, items: [], next: null, pages: 1, counts: null, kind: error?.status === 403 ? "denied" : "down" }, ...(error?.status === 403 ? { item: null } : {}) }); }
  });
  const more = () => inTurn(async () => {
    const { next, items, pages } = state.list;
    if (!next) return;
    const page = await read(`${API}?cursor=${encodeURIComponent(next)}`).catch(() => null);
    set({ list: page ? { ...state.list, items: joined(items, page.items), next: page.next, counts: page.counts, pages: pages + 1, part: false } : { ...state.list, part: true } });
  });
  /** One as it is now, also in the list, without reading all of it again. */
  const put = (item) => ({ item: { ...item, is: "ready" }, list: { ...state.list, items: state.list.items.map((one) => (one.id === item.id ? { ...one, ...item } : one)), counts: counted(state.list.items.find(({ id }) => id === item.id)?.state ?? item.state, item.state) } });
  /** How many there are after one leaves `was` for `is`. `null`: it was not there, or it is not there any more. */
  function counted(was, is) {
    const { counts } = state.list;
    return counts && was !== is ? { ...counts, ...(was ? { [was]: counts[was] - 1 } : {}), ...(is ? { [is]: counts[is] + 1 } : {}) } : counts;
  }
  /** What has just been told or deleted is seen at once: the page never says that it is done above a list that says otherwise. */
  const added = (item) => (state.list.kind !== "ready" || state.list.items.some(({ id }) => id === item.id) ? state.list : { ...state.list, items: [item, ...state.list.items], counts: counted(null, item.state) });
  const without = ({ id }) => { const one = state.list.items.find((item) => item.id === id); return one ? { ...state.list, items: state.list.items.filter((item) => item !== one), counts: counted(one.state, null) } : state.list; };

  // ── The open one ──
  const replyKey = (id) => "problem:" + id;
  async function open(id) {
    const mine = ++run;
    if (!UUID.test(id ?? "")) return state.item && set({ item: null, reply: null, problem: null });
    if (state.item?.id !== id) set({ item: { id, is: "loading" }, problem: null, reply: { ...EMPTY, id: uuid(), ...recall(replyKey(id)), problem: null, sending: false } });
    const next = await read(`${API}/${id}`).then(({ item }) => put(item), (error) => ({ item: [403, 404].includes(error?.status) ? { id, is: "gone" } : state.item?.is === "ready" ? state.item : { id, is: "down" } }));
    if (mine !== run) return;
    // Whoever is answering finds out before they send that somebody else has written.
    const before = state.item, last = next.item.last?.by, wrote = before.is === "ready" && next.item.revision > before.revision && last?.id !== me && (state.reply?.text || state.reply?.picture);
    set({ ...next, ...(wrote ? { reply: { ...state.reply, problem: "changed", who: last?.name ?? "" } } : {}) });
    if (next.item.unread) await seen(next.item);
  }
  /** What is on screen has been read, up to its last message and no further. */
  async function seen({ id, messages, unread }) {
    const answer = await send(`${API}/${id}/seen`, { last: messages.at(-1).id }).catch(() => null);
    // It stays marked in this page while it is open: it is what the person came to see.
    if (answer?.status === 200) set({ list: { ...state.list, items: state.list.items.map((one) => (one.id === id ? { ...one, unread: 0 } : one)) }, ...(state.item?.id === id ? { item: { ...state.item, fresh: unread } } : {}) });
  }

  /** What was sent has arrived: its draft goes, unless something else has been written there since. */
  const clear = (key, id) => { if (recall(key)?.id === id) keep(key, null); };

  /** A picture for the form or for the answer: what is seen is what is sent. */
  async function picture(where, file) {
    if (!file || !state[where] || state[where].sending) return;
    change(where, { drawing: true });
    const { id } = state[where], still = () => state[where]?.id === id;
    const drawn = await draw(file).then((picture) => ({ picture }), (error) => ({ problem: error?.kind ?? "type" }));
    if (still()) change(where, { ...drawn, drawing: false }, drawn.problem ?? null);
  }
  function change(where, own, problem = null) {
    if (state[where].sending) return;
    const next = { ...state[where], ...own, problem, who: "" };
    if (going.has(next.id)) next.id = uuid();
    keep(where === "form" ? "tell:" + next.kind : replyKey(state.item.id), where === "form" ? { title: next.title, text: next.text, id: next.id, picture: next.picture } : { text: next.text, id: next.id, picture: next.picture });
    set({ [where]: next });
  }
  const sent = (picture) => (picture ? { png: picture.png } : null);

  /** Answers, and with `to` also solves it or opens it again. */
  async function say(to = null) {
    const { item, reply } = state, text = written(reply.text);
    if (reply.sending || reply.drawing) return false;
    if (!text && !reply.picture && !to) return set({ reply: { ...reply, problem: "missing" } }), false;
    const waiting = { ...reply, sending: true, problem: null, who: "" };
    set({ reply: waiting, done: null, problem: null });
    const answer = await onTheWay(reply.id, send(`${API}/${item.id}/messages`, { request_id: reply.id, revision: item.revision, text, picture: sent(reply.picture), state: to }));
    const here = state.item?.id === item.id, now = answer?.body?.item;
    if (answer && [200, 201].includes(answer.status)) {
      clear(replyKey(item.id), reply.id);
      set({ ...(here ? { ...put(now), ...(state.reply?.id === reply.id ? { reply: { ...EMPTY, id: uuid(), problem: null, sending: false } } : {}) } : {}), done: { key: item.id, action: { solved: "solve", open: "reopen" }[to] ?? "reply", title: item.title } });
      load({ quiet: true });
      return true;
    }
    const { kind, who } = whyNot(answer);
    if (!here) return false;
    // What had arrived was the send before: this one, with other words, is another one.
    const again = state.reply === waiting ? { ...reply, sending: false, problem: kind, who, ...(kind === "arrived" ? { id: uuid() } : {}) } : state.reply;
    if (again !== state.reply) keep(replyKey(item.id), { text: again.text, id: again.id, picture: again.picture });
    set({ reply: again, ...(now ? put(now) : kind === "gone" ? { item: { id: item.id, is: "gone" } } : {}) });
    if (["gone", "denied"].includes(kind)) await load({ quiet: true });
    return false;
  }
  async function remove() {
    const { item } = state;
    if (state.busy) return false;
    set({ busy: "delete", problem: null, done: null });
    const answer = await send(`${API}/${item.id}/delete`, { revision: item.revision }).catch(() => null), { kind, who } = whyNot(answer), gone = answer?.status === 200 || kind === "gone";
    if (gone) keep(replyKey(item.id), null);
    set({ busy: null, ...(gone ? { done: { key: item.id, action: "delete", title: item.title }, list: without(item) } : { problem: { kind, who }, ...(answer?.body?.item ? put(answer.body.item) : {}) }) });
    if (gone) show(null);
    await load({ quiet: true });
    return gone;
  }

  // ── Telling one ──
  function tell({ title = "", kind = "problem" } = {}) {
    const kept = recall("tell:" + kind);
    set({ form: { ...EMPTY, title, id: uuid(), ...(title ? {} : kept), kind, about: true, problem: null, sending: false }, done: null });
  }
  async function submit() {
    const { form } = state, title = oneLine(form.title);
    if (form.sending || form.drawing) return;
    if (titleProblem(title)) return set({ form: { ...form, problem: title ? "failed" : "missing" } });
    const waiting = { ...form, sending: true, problem: null }, about = form.about ? from : { page: null, device: null }, key = "tell:" + form.kind;
    set({ form: waiting });
    const answer = await onTheWay(form.id, send(API, { request_id: form.id, kind: form.kind, title, text: written(form.text), page: about.page, device: about.device, picture: sent(form.picture) })), { kind } = whyNot(answer), item = answer?.body?.item;
    if (answer && [200, 201].includes(answer.status)) {
      clear(key, form.id);
      set({ ...(state.form?.id === form.id ? { form: null } : {}), done: { key: item.id, action: "tell", title: item.title }, list: added(item) });
      await load({ quiet: true });
      return state.form ? undefined : show(null);
    }
    if (kind !== "arrived" || !item) {
      if (state.form === waiting) set({ form: { ...form, problem: kind } });
      return kind === "denied" ? load({ quiet: true }) : undefined;
    }
    // It had arrived, and what was written after is another thing to say: it waits, unsent, under what was told. Whoever
    // has closed it, or is writing something else, finds it as a draft.
    if (state.form !== waiting) return load({ quiet: true });
    keep(key, null);
    keep(replyKey(item.id), { text: [title === item.title ? "" : title, written(form.text)].filter(Boolean).join("\n\n"), id: uuid(), picture: form.picture });
    set({ form: null, item: null });
    show(item.id);
    await load({ quiet: true });
    if (state.reply) set({ reply: { ...state.reply, problem: "arrived" } });
  }

  return {
    state: () => state, subscribe(tell_) { listeners.add(tell_); return () => listeners.delete(tell_); }, load, more, open, say, remove, tell, submit, from,
    write: (own) => change("form", own), answer: (own) => change("reply", own), picture, closeForm: () => set({ form: null }), dismiss: () => set({ done: null }), forgive: () => set({ problem: null }),
    /** What was prepared elsewhere for whoever told it, after what was already written. */
    prepare: (text, done) => { change("reply", { text: [state.reply.text, text].filter(Boolean).join("\n\n") }); set({ done }); },
    /** The open ones this person may read, whatever the page. */
    count: () => state.list.counts?.open ?? 0,
    /** Until it is known, or if it cannot be read, the button is there and the server decides. */
    mayTell: () => state.list.kind !== "denied",
  };
}
