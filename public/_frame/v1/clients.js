// OikSys frame v1 · Clients: the list of the person's clients and, with ?cliente=<cl_…>, one of them beside it. What it
// reads is in clients-reads.js, what it remembers in clients-state.js, and clients-view.js draws it.
import { data, session, read, send, drafts, leaving, band, returned, said, startFrame, PAGES, T } from "./work-frame.js";
import { isCompany } from "./known-topics.js";
import { API as PROBLEMS } from "./problems-model.js";
import { createClients } from "./clients-state.js";
import { clientReads } from "./clients-reads.js";
import { createContext } from "./clients-context.js";
import { createProposed } from "./proposed-texts.js";
import { createFirst } from "./client-first.js";
import { createCard } from "./client-card.js";
import { createPeople, openingDirectory } from "./people.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { createUnsent } from "./unsent.js";
import { createNoteAnswers, sendAnswer } from "./note-answers.js";
import { perform, problemText, wayOut } from "./work-actions.js";
import { plain } from "./work-controls.js";
import { createAsking, readAnswer } from "./requests.js";
import { homeReads } from "./home-reads.js";
import { connectHref } from "./plane-link.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { mountClients } from "./clients-view.js";

startFrame();
const manages = (data.can ?? []).includes("clients"), blocks = [{ id: "card" }, ...data.blocks ?? []].flatMap((block) => (block.id === "ads" ? [block, { ...block, id: "attention" }] : block.id === "context" ? [block, { ...block, id: "reads" }] : [block])), has = (id) => blocks.some((block) => block.id === id);
// Tareas sends the person's rows, but has no client block. Only an open client needs to know whether the link applies to it.
const tasks = data.catalogue?.flatMap(group => group.items).find(item => item.id === "plane-tasks");
if (tasks && !has("app:plane-tasks")) blocks.push({ id: "app:plane-tasks", label: tasks.label });
const at = (query) => location.pathname + (query === "?" ? "" : query);
// Keep a telephone or a name out of server requests. Old links with ?buscar= still work.
function addressOf(query) {
  const values = new URLSearchParams(query), words = values.get("buscar");
  values.delete("buscar");
  const fragment = words ? (values.has("cliente") ? "#buscar=" : "#q=") + encodeURIComponent(words) : "";
  return at("?" + values.toString()) + fragment;
}
const address = {
  search() {
    const values = new URLSearchParams(location.search), hash = new URLSearchParams(location.hash.slice(1));
    if (hash.has("q") && !values.has("cliente")) values.set("buscar", hash.get("q"));
    else if (hash.has("buscar")) values.set("buscar", hash.get("buscar"));
    return "?" + values.toString();
  },
  href: addressOf,
  push(query) { history.pushState(null, "", addressOf(query)); },
  replace(query) {
    const target = addressOf(query);
    const archive = location.hash.startsWith("#archivados") && !target.includes("cliente=");
    history.replaceState(null, "", archive ? target.replace(/(#.*)?$/, (_, hash) => "#archivados" + (hash ? "&" + hash.slice(1) : "")) : target);
  },
};
// What they have written and not sent, in a conversation or over what an agent prepared, is the same as in Inicio.
const unsent = createUnsent({ read, send, drafts });
sentOnLeaving(unsent, { out: leaving });
const directory = openingDirectory(read);
returned(directory.end);
// The notices of the agents and the problems people tell are of no client.
const work = homeReads({ data, read: directory.read, pages: PAGES, unsent });
delete work.sources.agents;
delete work.sources.problems;
const reads = clientReads({ read: directory.read, blocks, work, manages, session: { installed: { plane: Boolean(data.plane) }, plane_connected: !(data.notes ?? []).includes("connect_plane") } });
const clients = createClients({ reads, blocks: has("context") ? [...blocks, { id: "colleagues" }] : blocks, send, drafts, address, manages, figures: has("ads"), timeZone: data.time_zone, done: said(() => clients.state().done) });
// The same six seconds to take a press back as in Inicio. A later form is never submitted by an earlier press.
const pending = createDecisions({ ready: session, run: async ({ key, form, one, body, version }) => {
  if (key === "request") {
    const answer = await send(PROBLEMS, body);
    const ok = [200, 201].includes(answer.status);
    if (ok) drafts.set("clients:access", null);
    return { ok };
  }
  if (key === "create" && clients.state().form?.id === form) await clients.save();
  if (key === "archive") await clients.archive(one, version);
  if (key === "recover") await clients.recover(one);
  return { ok: true };
} });
sentOnLeaving(pending, { out: leaving });
pending.can();
const context = createContext({ read, send, drafts, me: data.person?.id ?? "", tell: (...did) => { clients.tell(...did); clients.ended("context", "unconfirmed"); proposed.again(did[2]); },
  block: { get: (id) => clients.said(id, "context"), put: (id, answer) => clients.say(id, "context", answer), again: async (id) => clients.client()?.id === id && clients.retry("context"), gone: () => clients.fresh() } });
// Its logo, its colour, what it is and who to talk to there. The list has the first two: it is read again with them.
const card = createCard({ read, send, drafts, ready: session, first: () => decisions.flush(), tell: (what, title, id) => { clients.tell(what, title, id); if (what === "card") clients.fresh(); },
  block: { get: (id) => clients.said(id, "card"), put: (id, answer) => clients.say(id, "card", answer), gone: () => clients.fresh() } });
sentOnLeaving(card, { out: leaving });
const people = createPeople(directory);
// What their agent proposes to be known of it. Without the block of what is known, nothing of this is asked for.
const known = (id) => clients.client()?.id === id && clients.retry("context");
const proposed = createProposed({ read, send, drafts, ready: session, stale: known, kept: (id, text) => { clients.tell("written", text.title, id); known(id); clients.ended("context", "unconfirmed"); } });
sentOnLeaving(proposed.decisions, { out: leaving });
let proposedDone = null;
proposed.decisions.subscribe(() => { const last = proposed.decisions.last(); if (last?.kind === "done" && last.key !== proposedDone) { proposedDone = last.key; clients.ended("proposed"); } });
// What this person asks about a client, from its page.
const asking = createAsking({ read, send, drafts, unsent, done: (...did) => { clients.tell(...did); clients.ended("requests"); }, told: readAnswer(data.person?.id ?? "", send), known: (id) => clients.client()?.id === id && clients.retry("context") });

let drawn = () => {};
const first = createFirst({ read, send, session, manages, draw: () => drawn() });
unsent.subscribe(() => drawn());
// What is decided here waits six seconds, one thing at a time: the answers that come from a note of the client, and the ones about a
// piece in large (`action`), which can still be taken back once it is closed.
const notes = createNoteAnswers({ read, tell: () => drawn() }), answer = sendAnswer(send), settled = new Set();
const decisions = createDecisions({ ready: session, run: (one) => (one.action === "answer" ? perform(send, "answer", one) : answer(one)) });
sentOnLeaving(decisions, { out: leaving });
/** A piece that has just been decided does not wait any more, until its application has been read again and says what it does. */
const decided = (key) => { const one = decisions.of(key); return one?.action === "answer" && (["held", "sending"].includes(one.kind) || (one.kind === "done" && !settled.has(one.press.key))); };
/** What an application says of the client, and what waits, once it has taken an answer or has said why not. */
async function readAgain({ key, press }) {
  const app = blocks.find(({ id }) => id.startsWith("app:") && key.startsWith(id + ":"))?.id;
  if (app) {
    const one = clients.state().list.clients.find((item) => item.id === decisions.of(key)?.client);
    await Promise.all([one && clients.preview(one, app), clients.ended(app)]);
  }
  settled.add(press.key);
  drawn();
}
decisions.subscribe(() => {
  const last = decisions.last(), one = clients.client();
  if (last?.action === "answer") {
    if (last.kind === "held") card.flush();
    if (last.kind === "done") { if (last.words) drafts.set(`layer:${last.key}:${last.answer}`, ""); clients.tell("answered", last.title, last.client ?? one?.id, last.past); readAgain(last); }
    if (last.kind === "refused") { clients.tell("answered", last.title, last.client ?? one?.id, problemText(last.problem)); if (!wayOut(last.problem)) readAgain(last); }
    return;
  }
  if (last?.kind === "done") { decisions.dismiss(); if (one) clients.retry("context"); clients.tell("noteSent", last.title); clients.ended("requests", "context", "unconfirmed"); }
  if (last?.kind === "refused" && !["unknown", "down"].includes(last.problem.kind)) { notes.again(last.key); if (last.problem.kind === "context" && one) clients.retry("context"); }
});
clients.subscribe(() => { const one = clients.client(); if (one) notes.seen(clients.rowsOf(one.id)); });
/** A piece in large, over the page. `there`: whether the page has it, waiting or not. `back`: what was being answered, when somebody has taken it back. */
const openPiece = async (series, at, { find, there, back }) => (await import("./layer.js")).openLayer({ series, at, find, back, decisions, reread: async () => { await fresh; return there; } });
let fresh = null;

const top = band({ onBack: () => clients.open(null) });
const backName = document.querySelector(".ok-band-back span");
const show = () => {
  const { list, chosen, registered } = clients.state(), one = clients.client();
  // A zero says that there is none: whoever registers them sees it when the registry says so.
  const n = list.clients.filter((one) => !isCompany(one.name)).length;
  top.count(list.kind === "ready" && (n || !manages || registered === 0) ? n : null);
  const bar = document.querySelector(".ok-topbar");
  if (chosen.kind === "list") bar.dataset.okGround = "hero";
  else delete bar.dataset.okGround;
  top.open(chosen.kind !== "list");
  const office = isCompany(one?.name);
  if (backName) backName.textContent = office ? T.close : T.titles.clients;
  document.title = one ? `${one.name} · ${T.titles.clients} · OikSys` : `${T.titles.clients} · OikSys`;
};
clients.subscribe(show);
// With the list read, a page that has been loaded again goes back to what was being written, without waiting for the rest.
let began = false;
clients.subscribe(() => {
  const one = clients.client();
  if (!began && clients.state().list.kind === "ready") { began = true; if (one) context.back(one.id); }
  context.seen(one?.id);
  asking.seen(one?.id ?? null, one && clients.said(one.id, "context"), isCompany(one?.name));
  // What a yes needs is read with the page, and not when the buttons are already in front.
  if (one && has("context")) { proposed.seen(one.id); proposed.decisions.can(); }
});
show();
top.offer(false);
addEventListener("popstate", clients.moved);
// In the bar at the top, «Clientes» goes back to the list without loading the page again.
document.querySelector('.ok-topnav [aria-current="page"]')?.addEventListener("click", (event) => { if (plain(event) && clients.state().chosen.kind !== "list") { event.preventDefault(); clients.open(null); } });
returned((sure) => { first.refresh(); if (has("context")) proposed.again(clients.client()?.id); return fresh = clients.fresh(sure); });
clients.start().then((opening) => opening?.blocks).finally(directory.end);
// With the page left open, whether somebody has answered what this person asked: as Ayuda and Inicio, from time to time, and not in front of something that is being written.
setInterval(() => { const one = clients.client(); if (one && !document.hidden && !document.querySelector(".ok-ask")) asking.again(one.id); }, 30_000);
drawn = mountClients(document.querySelector("[data-ok-clients]"), { clients, read, first, notes, decisions, pending, drafts, decided, context, proposed, card, people, asks: asking, open: openPiece, data, blocks, costs: reads.costs, manages,
  recipients: async () => (await readAdministrators()).filter((name) => name !== data.person?.name),
  // Nobody asks themselves.
  administrators: async () => namedSentence("{who}", (await readAdministrators()).filter((name) => name !== data.person?.name), T.clients.admins),
  // Whether they can connect their account by themselves, only the session knows.
  connect: async () => ((await session()).plane_connectable === true ? connectHref("/auth/plane/connect") : null) });
