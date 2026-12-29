// OikSys frame v1 · what Ayuda remembers of the problems people tell (docs/contracts/oiksys-problems-v1.md): the list, the
// open one, what is being answered and the form. No DOM (tests/problems-state.test.mjs): problems-view.js subscribes.
//
// Nothing is sent again by itself. What is written stays, with the identifier of its send, until the server says yes: so
// pressing again never tells the same thing twice, and what somebody else wrote meanwhile is seen before answering. While
// something is on its way it cannot be changed, also after closing it and opening it again: its answer is only of it.
import { API, joined, oneLine, titleProblem, UUID, written } from "./problems-model.js";

const EMPTY = { text: "", picture: null };
/** A picture goes up slowly on a phone. */
const SLOW = { timeout: 60_000 };
const ok = (answer) => [200, 201].includes(answer?.status);
/** Why it was not kept, from the status and the code of the answer; without an answer, nobody knows. */
export function whyNot(answer) {
  const code = answer?.body?.error?.code, kinds = { changed: "changed", already_sent: "arrived", picture_invalid: "picture", too_large: "large", too_many: "many", result_unknown: "unknown" };
  return { kind: !answer || (answer.status >= 500 && !code) ? "unknown" : kinds[code] ?? { 403: "denied", 404: "gone", 413: "large", 429: "many" }[answer.status] ?? "failed", who: answer?.body?.error?.by ?? "" };
}

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  @param {(url: string, body: object, method?: string, how?: { timeout?: number }) => Promise<{ status: number, body: any }>} o.send
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts  in this tab, until it is sent
 * @param {(id: string | null) => void} o.show  opens one of them, or the list
 * @param {string} o.me  @param {{ page: string | null, device: string | null }} [o.from]  what is sent besides, as it is read
 * @param {(file: Blob) => Promise<{ png: string, src: string, width: number, height: number }>} [o.draw]  a picture, drawn again (problems-picture.js)
 * @param {object | null} [o.done]  what the page before this one was saying
 */
export function createProblems({ read, send, drafts, show, me, from = { page: null, device: null }, draw, done = null, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set(), going = new Map();
  let state = { list: { kind: "loading", items: [], next: null, pages: 1, counts: null }, item: null, reply: null, form: null, busy: null, problem: null, done }, run = 0, line = Promise.resolve();
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };
  const inTurn = (work) => (line = line.then(work, work));
  /** One write: `null` when no answer came. */
  const write = (url, body) => send(url, body, "POST", body.picture ? SLOW : undefined).catch(() => null);

  // ── What is half written ──
  // The picture goes apart: where the browser has no room for it, the words are kept all the same.
  const recall = (key) => { try { const own = JSON.parse(drafts.get(key)), picture = JSON.parse(drafts.get(key + ":picture")); return own && { ...own, picture }; } catch { return null; } };
  /** `open`: whether its form is in front, for when the page is loaded again. */
  function keep(key, own, open = false) {
    const { title, text, id, about, picture } = own ?? {};
    drafts.set(key, title || text || picture ? JSON.stringify({ title, text, id, about, open }) : null);
    drafts.set(key + ":picture", picture ? JSON.stringify(picture) : null);
  }
  const fresh = () => ({ ...EMPTY, id: uuid() });
  /** As it was left, or as it is on its way. */
  const half = (key, first = {}) => going.get(key) ?? { ...first, ...fresh(), ...recall(key), open: undefined, problem: null, who: "", sending: false };

  // ── The list ──
  /** As many pages as there are in view, so that reading again takes none away. */
  async function inView() {
    let page, items = [], left = state.list.pages;
    do { page = await read(API + (page ? `?cursor=${encodeURIComponent(page.next)}` : "")); items = joined(items, page.items); } while (page.next && --left > 0);
    return { items, next: page.next, counts: page.counts };
  }
  /** `quiet`: a failure takes nothing away. With `sure`, after a long while away, what cannot be read again does not stay either. */
  const load = ({ quiet = false, sure = false } = {}) => inTurn(async () => {
    if (!quiet && state.list.kind === "down") set({ list: { ...state.list, kind: "loading" } });
    try { set({ list: { ...state.list, kind: "ready", part: false, ...await inView() } }); }
    catch (error) {
      const denied = error?.status === 403;
      if (!quiet || sure || denied) set({ list: { kind: denied ? "denied" : "down", items: [], next: null, pages: 1, counts: null }, ...(denied ? { item: null } : {}) });
    }
  });
  const more = () => inTurn(async () => {
    const { next, items, pages } = state.list;
    if (!next) return;
    const page = await read(`${API}?cursor=${encodeURIComponent(next)}`).catch(() => null);
    set({ list: page ? { ...state.list, items: joined(items, page.items), next: page.next, counts: page.counts, pages: pages + 1, part: false } : { ...state.list, part: true } });
  });
  /** How many there are after one leaves `was` for `is`. `null`: it was not there, or it is not there any more. */
  function counted(was, is) {
    const { counts } = state.list;
    return counts && was !== is ? { ...counts, ...(was ? { [was]: counts[was] - 1 } : {}), ...(is ? { [is]: counts[is] + 1 } : {}) } : counts;
  }
  /** One as it is now, in the list without reading all of it again, and open if it is the one in front. */
  const put = (item) => ({ ...(state.item?.id === item.id ? { item: { ...item, is: "ready" } } : {}),
    list: { ...state.list, items: state.list.items.map((one) => (one.id === item.id ? { ...one, ...item } : one)), counts: counted(state.list.items.find(({ id }) => id === item.id)?.state ?? item.state, item.state) } });
  /** What has just been told or deleted is seen at once: the page never says that it is done above a list that says otherwise. */
  const added = (item) => (state.list.kind !== "ready" || state.list.items.some(({ id }) => id === item.id) ? state.list : { ...state.list, items: [item, ...state.list.items], counts: counted(null, item.state) });
  const without = ({ id }) => { const one = state.list.items.find((item) => item.id === id); return one ? { ...state.list, items: state.list.items.filter((item) => item !== one), counts: counted(one.state, null) } : state.list; };

  // ── The open one ──
  const replyKey = (id) => "problem:" + id;
  async function open(id, { sure = false } = {}) {
    const mine = ++run;
    if (!UUID.test(id ?? "")) return state.item && set({ item: null, reply: null, problem: null });
    if (state.item?.id !== id) set({ item: { id, is: "loading" }, problem: null, reply: half(replyKey(id)), ...(state.done?.key === id ? {} : { done: null }) });
    const next = await read(`${API}/${id}`).then(({ item }) => item, (error) => ({ id, is: [403, 404].includes(error?.status) ? "gone" : "down" }));
    if (mine !== run) return;
    const before = state.item;
    if (next.is) return next.is === "gone" || sure || before.is !== "ready" ? set({ item: next }) : undefined;
    // Whoever is answering finds out before they send that somebody else has written. What was new stays marked while it is open.
    const wrote = before.is === "ready" && next.revision > before.revision && next.last.by.id !== me && (state.reply.text || state.reply.picture), { item, list } = put(next);
    set({ list, item: { ...item, ...(before.is === "ready" && next.revision === before.revision ? { fresh: before.fresh } : {}) }, ...(wrote ? { reply: { ...state.reply, problem: "changed", who: next.last.by.name ?? "" } } : {}) });
    if (next.unread) await seen(next);
  }
  /** What is on screen has been read, up to its last message and no further. */
  async function seen({ id, messages, unread }) {
    const answer = await write(`${API}/${id}/seen`, { last: messages.at(-1).id });
    // It stays marked in this page while it is open: it is what the person came to see.
    if (answer?.status === 200) set({ list: { ...state.list, items: state.list.items.map((one) => (one.id === id ? { ...one, unread: 0 } : one)) }, ...(state.item?.id === id ? { item: { ...state.item, unread: 0, fresh: unread } } : {}) });
  }

  /** A picture for the form or for the answer: what is seen is what is sent. */
  async function picture(where, file) {
    const own = state[where], still = () => state[where]?.id === own.id;
    if (!file || !own || own.sending) return;
    set({ [where]: { ...own, drawing: true, problem: null } });
    const drawn = await draw(file).then((picture) => ({ picture }), (error) => ({ problem: error?.kind ?? "type" }));
    if (still()) change(where, { ...(drawn.picture ? drawn : {}), drawing: false }, drawn.problem ?? null);
  }
  function change(where, own, problem = null) {
    if (!state[where] || state[where].sending) return;
    const next = { ...state[where], ...own, problem, who: "" };
    keep(where === "form" ? formKey(next.kind) : replyKey(state.item.id), next, where === "form");
    set({ [where]: next });
  }
  const sent = (picture) => (picture ? { png: picture.png } : null);

  /** Answers, and with `to` also solves it or opens it again. */
  async function say(to = null) {
    const { item, reply } = state, key = replyKey(item.id), text = written(reply.text), action = { solved: "solve", open: "reopen" }[to] ?? "reply";
    if (reply.sending || reply.drawing) return false;
    if (!text && !reply.picture && !to) return set({ reply: { ...reply, problem: "missing" } }), false;
    const waiting = { ...reply, sending: true, problem: null, who: "" }, here = () => state.item?.id === item.id;
    going.set(key, waiting);
    set({ reply: waiting, done: null, problem: null });
    const answer = await write(`${API}/${item.id}/messages`, { request_id: reply.id, revision: item.revision, text, picture: sent(reply.picture), state: to }), now = answer?.body?.item;
    going.delete(key);
    // What was being read before this answer does not have what it says.
    if (here()) run++;
    if (ok(answer)) {
      keep(key, null);
      set({ ...put(now), ...(here() ? { reply: half(key) } : {}), done: { key: item.id, action, title: item.title } });
      load({ quiet: true });
      return true;
    }
    const { kind, who } = whyNot(answer);
    // What had arrived was the send before: this one, with other words, is another one.
    const again = { ...reply, problem: kind, who, ...(kind === "arrived" ? { id: uuid() } : {}) };
    keep(key, again);
    set({ ...(now ? put(now) : {}), ...(here() ? { reply: again, ...(kind === "gone" ? { item: { id: item.id, is: "gone" } } : {}) } : { done: { key: item.id, action, title: item.title, problem: { kind, who } } }) });
    if (["gone", "denied"].includes(kind)) await load({ quiet: true });
    return false;
  }
  async function remove() {
    const { item } = state, here = () => state.item?.id === item.id, said = { key: item.id, action: "delete", title: item.title };
    if (state.busy) return false;
    set({ busy: "delete", problem: null, done: null });
    const answer = await write(`${API}/${item.id}/delete`, { revision: item.revision }), { kind, who } = whyNot(answer), gone = answer?.status === 200 || kind === "gone", now = answer?.body?.item, problem = { action: "delete", kind, who };
    if (here()) run++;
    if (gone) keep(replyKey(item.id), null);
    set({ busy: null, ...(now ? put(now) : {}), ...(gone ? { done: said, list: without(item) } : here() ? { problem } : { done: { ...said, problem } }) });
    if (gone && here()) show(null);
    await load({ quiet: true });
    return gone;
  }

  // ── Telling one ──
  const formKey = (kind) => "tell:" + kind;
  /** `title`: the words of a search, to begin with. What was left half written goes before them: it is still in its box. */
  function tell({ title = "", kind = "problem" } = {}) {
    const key = formKey(kind), form = { ...half(key, { title, about: true }), kind };
    if (state.form && state.form.kind !== kind) closeForm();
    if (recall(key)) keep(key, form, true);
    set({ form, done: null });
  }
  /** The page has been loaded again with the form open and something written in it: it goes on where it was. */
  const resume = () => { const kind = ["problem", "tool"].find((one) => recall(formKey(one))?.open); if (kind) tell({ kind }); };
  function closeForm() {
    const { form } = state;
    if (form && recall(formKey(form.kind))) keep(formKey(form.kind), form);
    if (form) set({ form: null });
  }
  async function submit() {
    const { form } = state, key = formKey(form.kind), title = oneLine(form.title);
    if (form.sending || form.drawing) return;
    if (titleProblem(title)) return set({ form: { ...form, problem: title ? "failed" : "missing" } });
    const waiting = { ...form, sending: true, problem: null }, about = form.about ? from : { page: null, device: null };
    keep(key, form, true);
    going.set(key, waiting);
    set({ form: waiting });
    const answer = await write(API, { request_id: form.id, kind: form.kind, title, text: written(form.text), page: about.page, device: about.device, picture: sent(form.picture) }), { kind } = whyNot(answer), item = answer?.body?.item;
    going.delete(key);
    // They may have closed it, and be doing something else: nothing is taken from under them.
    const here = state.form?.id === form.id;
    if (ok(answer)) {
      keep(key, null);
      set({ ...(here ? { form: null } : {}), done: { key: item.id, action: "tell", title: item.title }, list: added(item) });
      if (here) show(null);
      return load({ quiet: true });
    }
    if (kind !== "arrived" || !item) {
      const problem = { kind };
      set(here ? { form: { ...form, problem: kind } } : { done: { action: "tell", title, problem } });
      return kind === "denied" ? load({ quiet: true }) : undefined;
    }
    // It had arrived, and what was written after is another thing to say: it waits, unsent, under what was told.
    const under = half(replyKey(item.id));
    keep(key, null);
    keep(replyKey(item.id), { ...under, text: [under.text, title === item.title ? "" : title, written(form.text)].filter(Boolean).join("\n\n"), picture: form.picture ?? under.picture });
    set({ ...(here ? { form: null } : { done: { key: item.id, action: "tell", title: item.title } }), list: added(item) });
    if (here) show(item.id);
    if (state.item?.id === item.id) set({ reply: { ...half(replyKey(item.id)), problem: "arrived" } });
    await load({ quiet: true });
  }

  /** Reads again when they come back to the tab, and from time to time. What they are writing stays whatever answers. */
  async function again(sure = false) {
    if (state.busy || state.reply?.sending) return;
    if (sure) set({ done: null });
    await Promise.all([load({ quiet: true, sure }), state.item && open(state.item.id, { sure })]);
  }

  return {
    state: () => state, subscribe(tell_) { listeners.add(tell_); return () => listeners.delete(tell_); }, load, more, open, again, say, remove, tell, resume, submit, closeForm, picture, from,
    write: (own) => change("form", own), answer: (own) => change("reply", own), dismiss: () => state.done && set({ done: null }),
    /** The open ones this person may read, whatever the page. */
    count: () => state.list.counts?.open ?? 0,
    /** Until it is known, or if it cannot be read, the button is there and the server decides. */
    mayTell: () => state.list.kind !== "denied",
  };
}
