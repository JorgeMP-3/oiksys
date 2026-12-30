// OikSys frame v1 · Clients: the list of the person's clients and, with ?cliente=<cl_…>, one of them beside it. What it
// reads is in clients-reads.js, what it remembers in clients-state.js, and clients-view.js draws it.
import { data, session, read, send, drafts, leaving, band, returned, said, startFrame, PAGES, T } from "./work-frame.js";
import { createClients } from "./clients-state.js";
import { clientReads } from "./clients-reads.js";
import { createContext } from "./clients-context.js";
import { createCard } from "./client-card.js";
import { createPeople } from "./people.js";
import { createWorks } from "./client-works.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { createNoteAnswers, sendAnswer } from "./note-answers.js";
import { plain } from "./work-controls.js";
import { answersRead, createAsking } from "./requests.js";
import { homeReads } from "./home-reads.js";
import { connectHref } from "./plane-link.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { mountClients } from "./clients-view.js";

startFrame();
const manages = (data.can ?? []).includes("clients"), blocks = [{ id: "card" }, ...data.blocks ?? []].flatMap((block) => (block.id === "ads" ? [block, { ...block, id: "attention" }] : block.id === "context" ? [block, { ...block, id: "reads" }] : [block])), has = (id) => blocks.some((block) => block.id === id);
const at = (query) => location.pathname + (query === "?" ? "" : query);
const address = { search: () => location.search, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) };
// The notices of the agents and the problems people tell are of no client.
const work = homeReads({ data, read, pages: PAGES });
delete work.sources.agents;
delete work.sources.problems;
const reads = clientReads({ read, blocks, work, manages, session: { installed: { plane: Boolean(data.plane) }, plane_connected: !(data.notes ?? []).includes("connect_plane") } });
const clients = createClients({ reads, blocks, send, address, manages, figures: has("ads"), timeZone: data.time_zone, done: said(() => clients.state().done) });
const context = createContext({ read, send, drafts, me: data.person?.id ?? "", tell: (...did) => { clients.tell(...did); clients.ended("context", "unconfirmed"); },
  block: { get: (id) => clients.said(id, "context"), put: (id, answer) => clients.say(id, "context", answer), again: async (id) => clients.client()?.id === id && clients.retry("context"), gone: () => clients.fresh() } });
// Its logo, its colour, what it is and who to talk to there. The list has the first two: it is read again with them.
const card = createCard({ read, send, drafts, ready: () => session().catch(() => {}), tell: (what, title, id) => { clients.tell(what, title, id); if (what === "card") clients.fresh(); },
  block: { get: (id) => clients.said(id, "card"), put: (id, answer) => clients.say(id, "card", answer), gone: () => clients.fresh() } });
addEventListener("pagehide", card.leave);
const people = createPeople({ read });
// What this person asks about a client, from its page.
const asking = createAsking({ read, send, drafts, done: (...did) => clients.tell(...did), told: (id) => answersRead(data.person?.id ?? "").add(id), known: (id) => clients.client()?.id === id && clients.retry("context") });

/** A piece in large, over the page. When its application takes an answer, what it says of the client and what waits are read again. */
const openPiece = async (series, at, find) => (await import("./layer.js")).openLayer({ series, at, find, changed(key) {
  const app = blocks.find(({ id }) => id.startsWith("app:") && key.startsWith(id + ":"))?.id;
  if (app && clients.client()) clients.retry(app);
  if (app) clients.ended(app);
} });

let drawn = () => {};
// The answers that come from a note of the client: they wait six seconds, as every decision, and then the question goes from both places.
const notes = createNoteAnswers({ read, tell: () => drawn() }), decisions = createDecisions({ run: sendAnswer(send), ready: session });
sentOnLeaving(decisions, { out: leaving });
decisions.subscribe(() => {
  const last = decisions.last(), one = clients.client();
  if (last?.kind === "done") { decisions.dismiss(); if (one) clients.retry("context"); clients.tell("noteSent", last.title); clients.ended("requests", "context", "unconfirmed"); }
  if (last?.kind === "refused" && !["unknown", "down"].includes(last.problem.kind)) { notes.again(last.key); if (last.problem.kind === "context" && one) clients.retry("context"); }
});
clients.subscribe(() => { const one = clients.client(); if (one) notes.seen(clients.rowsOf(one.id)); });
// The latest work of each client, for the list.
const place = document.querySelector("[data-ok-clients]"), works = createWorks({ read, blocks: data.blocks ?? [], tell: () => drawn() });

const top = band({ onAction: () => clients.ask("create"), onBack: () => clients.open(null) });
const show = () => {
  const { list, chosen, registered } = clients.state(), one = clients.client();
  // A zero says that there is none: whoever registers them sees it when the registry says so.
  top.count(list.kind === "ready" && (list.clients.length || !manages || registered === 0) ? list.clients.length : null);
  top.open(chosen.kind !== "list");
  document.title = one ? `${one.name} · ${T.titles.clients} · OikSys` : `${T.titles.clients} · OikSys`;
};
clients.subscribe(show);
// With the list read, a page that has been loaded again goes back to what was being written, without waiting for the rest.
let began = false;
clients.subscribe(() => {
  const one = clients.client();
  if (!began && clients.state().list.kind === "ready") { began = true; if (one) context.back(one.id); }
  context.seen(one?.id);
  if (one) asking.seen(one.id, clients.said(one.id, "context"));
});
show();
top.offer(manages);
addEventListener("popstate", clients.moved);
// In the bar at the top, «Clientes» goes back to the list without loading the page again.
document.querySelector('.ok-topnav [aria-current="page"]')?.addEventListener("click", (event) => { if (plain(event) && clients.state().chosen.kind !== "list") { event.preventDefault(); clients.open(null); } });
returned((sure) => { if (clients.state().chosen.kind === "list") works.again(); return clients.fresh(sure); });
clients.start();
// With the page left open, whether somebody has answered what this person asked: as Ayuda and Inicio, from time to time, and not in front of something that is being written.
setInterval(() => { const one = clients.client(); if (one && !document.hidden && !document.querySelector(".ok-ask")) asking.again(one.id); }, 30_000);
drawn = mountClients(place, { clients, works, notes, decisions, context, card, people, asks: asking, open: openPiece, data, blocks, costs: reads.costs, manages,
  // Nobody asks themselves.
  administrators: async () => namedSentence("{who}", (await readAdministrators()).filter((name) => name !== data.person?.name), T.clients.admins),
  // Whether they can connect their account by themselves, only the session knows.
  connect: async () => ((await session()).plane_connectable === true ? connectHref("/auth/plane/connect") : null) });
