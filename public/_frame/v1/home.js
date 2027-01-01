// OikSys frame v1 · Inicio: it reads the sources, keeps what the person does (home-state.js) and gives it to whoever
// draws it (home-view.js). Which sources there are, the server says it in the page.
import { data, session, read, send, drafts, band, leaving, returned, startFrame, showBadge, HOME_REFRESH, PAGES } from "./work-frame.js";
import { createHome } from "./home-state.js";
import { toClassify } from "./home-model.js";
import { homeReads } from "./home-reads.js";
import { connectHref } from "./plane-link.js";
import { mountHome } from "./home-view.js";
import { isStacked } from "./work-controls.js";
import { createPeople, openingDirectory } from "./people.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { sendClientRequest } from "./before-clients.js";
import { createLater } from "./later.js";
import { createUnsent } from "./unsent.js";
import { askedAsTheirs, createAnswers, readAnswer } from "./requests.js";
import { createTold, toldOf } from "./withdrawn.js";
import { answersView } from "./requests-view.js";
import { createSending } from "./requests-send.js";
import { createChanges } from "./proposals-model.js";
import { changesView } from "./proposals.js";
import { sendingView } from "./requests-send-view.js";
import { changesSeen, createChanged } from "./context-changes.js";
import { createUnconfirmed } from "./context-unconfirmed.js";
import { changedView, unconfirmedView } from "./context-changes-view.js";
import { createHanded } from "./handed-in-home.js";
import { handedView } from "./handed-in-home-view.js";
import { pageOfFragment } from "./menu-model.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import T from "./es-work.js";

// A link of the previous home named its section behind a fragment (/#plan…): it goes to the page of that section.
const moved = pageOfFragment(location.hash, PAGES);
if (moved) location.replace(moved);
startFrame();
// The application installed on a phone opens here: its service worker keeps the styles, scripts and icons that carry a
// fingerprint, so it opens at once, and nothing else (/sw.js). A browser tab does not need it.
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) navigator.serviceWorker?.register("/sw.js", { scope: "/" }).catch(() => { /* it opens without it */ });
const may = (what) => (data.can ?? []).includes(what);
// What they write over something that waits for them is there in any page of theirs, until they send it.
const unsent = createUnsent({ read, send, drafts, over: (key) => { if (key.startsWith("change:")) home.load("changes").catch(() => {}); } });
// The answers to their questions that they have opened since this page is: they stay where they were until Inicio is opened again.
const openedHere = new Set();
const directory = openingDirectory(read);
returned(directory.end);
const { sources } = homeReads({ data, read: directory.read, pages: PAGES, held: () => answers?.held() ?? null, kept: (id) => openedHere.has(id), unsent });
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
let calm = true;
for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "scroll"]) addEventListener(type, () => { calm = false; }, { once: true, capture: true, passive: true });
// The questions about a client are read and answered in their own panel, and the ones that an agent prepared are sent from it. Both are made after the first read has begun.
const OWN = "requests:";
let answers = null, sending = null;
// What this person leaves for later waits in this browser, and in no other place.
const later = createLater({ person: data.person?.id ?? "" });
// What somebody withdrew while it waited for them is told once: when they leave the page, it is noted here which of it they have read.
const told = createTold({ add: toldOf(data.person?.id ?? "").add });
addEventListener("pagehide", told.leave);
addEventListener("pageshow", told.back);
document.addEventListener("visibilitychange", () => (document.hidden ? told.leave() : told.back()));
const home = createHome({ sources, send, address, timeZone: data.time_zone, calm: () => calm && !isStacked(), later: later.is, writing: (key) => key.startsWith(OWN) && [answers, sending].some((one) => one?.writing(key.slice(OWN.length))) });

/** Six seconds to take back an answer: until then its row is apart. What its application says is said by the row, that comes back. */
const decisions = createDecisions({ ready: session, run: async ({ key, action, press, title, body }) => {
  if (key === "request") return sendClientRequest(send, drafts, body);
  // It may have gone from the list in those six seconds, handed over or of a client that they no longer see: nothing is sent, and it is said.
  if (!home.find(key)) home.lost({ key, title });
  else if (await home.act(action, key, press)) return { ok: true };
  // Its row is no longer there to say why: that it was withdrawn is told apart, because then nothing of it stays in front.
  const { problems, done } = home.state(), why = done?.key === key ? done.action : "left";
  return { ok: false, problem: problems.get(key) ?? { kind: why === "withdrawn" ? why : "gone", text: T.actions.did[why] } };
} });
decisions.subscribe(() => {
  const last = decisions.last(), aside = home.state().aside;
  if (!last?.key || last.key === "request") return;
  if (last.kind === "held") { home.aside(last.key, true); if (home.state().open === last.key) home.go({ open: null }, { replace: true }); }
  else if (last.kind !== "sending" && aside.has(last.key)) home.aside(last.key, false);
  // One that is taken back is in front again. On a phone that would open its page under the layer.
  if (last.kind === "undone" && !isStacked() && home.row(last.key)) home.go({ view: "mine", open: last.key }, { replace: true });
  // What has just been approved is among what was done since yesterday.
  if (last.kind === "done") home.load(last.key.slice(0, last.key.indexOf(":", 4)));
});
sentOnLeaving(decisions, { out: leaving });
sentOnLeaving(unsent, { out: leaving });
/** A piece in large. Its layer comes the first time that somebody opens one. */
const open = async (series, key, back) => {
  const { openLayer } = await import("./layer.js");
  return openLayer({ series, at: key, decisions, back, find: (one) => home.row(one), reread: async () => { await fresh; return (one) => Boolean(home.row(one)); } });
};
let fresh = null;

const top = band({ onView: (view) => home.go({ view }), onBack: () => home.go({ open: null }) });
const show = () => {
  const { view, open, together } = home.state(), lists = home.lists(), beyond = home.beyond();
  const problem = [...lists.arrived, ...lists.mine.flatMap(group => group.rows)].filter(row => row.source === "problems" && row.icon !== "tool").sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  top.view(view, together ? { mine: home.mine(), arrived: lists.arrived.length + beyond.arrived, problemUpdate: problem?.context } : {});
  showBadge(home);
  top.open(Boolean(open));
};
home.subscribe(show);
show();
addEventListener("popstate", home.moved);
addEventListener("online", home.back);
const started = home.start();
// Whom to ask, by their names, or null without them.
const administrators = async () => namedSentence("{who}", (await readAdministrators()).filter((name) => name !== data.person?.name), T.clients.admins);
// Whether they can connect their account by themselves, only the session knows.
const NOTES = { choose_role: async () => {
  // Whoever has already said which one waits for it to be confirmed: they are not asked again.
  const { profile } = await read("/api/profile").catch(() => ({})), role = profile?.proposed_role && (await import("../../profile-model.js")).ROLES[profile.proposed_role];
  return role ? { id: "role_said", what: role } : { id: "choose_role", href: PAGES.perfil };
}, connect_plane: async () => ((await session()).plane_connectable === true ? { id: "connect_plane", href: connectHref("/auth/plane/connect") } : { id: "connect_ask", what: await administrators() ?? T.clients.anyone }) };
const notes = await Promise.all((data.notes ?? []).filter((id) => Object.hasOwn(NOTES, id)).map((id) => NOTES[id]().catch(() => null)));
const place = document.querySelector("[data-ok-home]"), { okNewInterface: until, okNewGuide: guide } = place.dataset;
// The first days of the new interface: one line with the way to the written guide, until the person closes it.
if (until) await import("./new-interface.js").then(({ stillNew, closedBy, close }) => { const user = data.person; if (user?.id && stillNew(until) && !closedBy(user)) notes.unshift({ id: "new_interface", href: guide, close: () => close(user) }); }).catch(() => { /* Inicio works without it */ });
const me = data.person?.id ?? "", people = createPeople(directory);
const kept = { read, send, drafts: unsent, finished: (id, what, title) => home.finished(OWN + id, what, title), left: (id) => { home.bare(OWN + id); return home.load("requests"); } };
sending = createSending(kept);
const readIt = readAnswer(me, send);
// A preview in Avisos must not mark a reply or a change as read, even when its panel loads on its own.
answers = createAnswers({ ...kept, stays: (id) => { home.go({ open: OWN + id }, { replace: true }); return home.load("requests"); } });
const changed = createChanged({ read, seen: () => {}, left: () => home.load("context") });
// Only the answer or the version actually on screen. Both receipts belong to this browser.
function markHere(row) {
  const text = changed.state()?.text, answer = answers.state()?.request;
  if (row.source === "context" && text?.id === row.id) return () => changesSeen(me).add({ id: row.id, version: text.version });
  if (row.source === "requests" && answer?.id === row.id && answer.state === "answered") return () => readIt(row.id);
}
/** Over what waits, opening an answer is reading it, once its words are there. Its notice is read with it, and the list does not move. */
function reads() {
  const { view, open: key } = home.state(), row = view === "mine" && key ? home.find(key) : null, request = answers.state()?.request;
  if (!row?.reply || openedHere.has(row.id) || document.hidden || request?.id !== row.id || request.state !== "answered") return;
  openedHere.add(row.id);
  readIt(row.id);
  home.rename(key, { unread: false });
}
// Confirming a text ends the notice of that change too.
const pending = createUnconfirmed({ read, send, me, left: () => home.load("unconfirmed"), finished: (id) => Promise.all([home.finished("unconfirmed:" + id, "confirmed"), home.load("context")]) });
const handed = createHanded({ send, finished: (id, what) => home.finished("handed:" + id, what), again: () => home.load("handed") });
// A list of changes with one yes: it is followed until it is done, whatever is open.
const changes = createChanges({ send, home, unsent, away: () => document.hidden });
home.subscribe(() => { const open = home.front(); for (const [own, one] of [[OWN, answers], [OWN, sending], ["context:", changed], ["unconfirmed:", pending]]) if (one.state() && open !== own + one.state().id) one.leave(); });
// The first one leads by itself, so its text may have been read long before somebody opens it: it is read again then.
let opened = null;
home.subscribe(() => {
  const { open } = home.state();
  if (open === opened) return;
  opened = open;
  for (const [own, one] of [["context:", changed], ["unconfirmed:", pending]]) if (one.state()?.kind === "ready" && open === own + one.state().id) one.look();
});
const shut = () => home.go({ open: null }), o = { timeZone: data.time_zone, close: shut }, toAnswer = answersView({ answers, me, name: data.person?.name, people, ...o }), toSend = sendingView({ sending, people, ...o });
const shown = mountHome(place, { home, data, read: directory.read, notes: notes.filter(Boolean), administrators, decisions, drafts, later, told, open, people, markHere, panels: { context: changedView({ changed, ...o }), unconfirmed: unconfirmedView({ pending, me, ...o }),
  handed: handedView({ handed, ...o }),
  changes: { ...changesView({ changes, me: data.person, ...o }), whole: true },
  requests: { panel: (row, view) => (row.prepared ? toSend : toAnswer).panel(row, view), turn: (row, view) => (row.prepared ? null : toAnswer.turn(row, view)), follow: () => { toAnswer.follow(); toSend.follow(); } } } });
started.finally(directory.end);
// The question in front has the same words in its panel, in its title and in its row.
for (const one of [sending, unsent]) one.subscribe(() => { const row = home.find(OWN + sending.state()?.id); if (row) home.rename(row.key, { title: askedAsTheirs(row, unsent).title }); });
for (const one of [answers, sending, changed, pending, handed, changes, people, unsent]) one.subscribe(shown.draw);
for (const one of [home, answers]) one.subscribe(reads);
// The conversations without a client had their own block in the previous home, and links that lead to it.
const pointed = () => { if (location.hash === "#por-clasificar") started.then(() => home.point(toClassify)); };
addEventListener("hashchange", pointed);
pointed();
returned((sure) => Promise.all([fresh = home.fresh(sure), shown.again(sure), ...[answers, sending, changed, pending].map((one) => one.state() && one.look(sure))]));
// A page left open goes on saying what is true: somebody else may have done, or undone, what is on it. It is read again a
// while after the last time, or after the last thing done here, and not in front of a question that is being answered.
// Somebody may be writing at the other end of the question that is open.
setInterval(() => { const now = answers.state(); if (now?.request && !now.busy && !document.hidden && !document.querySelector(".ok-ask")) answers.look(); }, 15_000);
// What was left for later comes back at its hour, and what another window of theirs has left goes there too.
setInterval(() => { if (home.later().length !== waiting) { waiting = home.later().length; home.again(); } }, 15_000);
let waiting = 0;
addEventListener("storage", (event) => { if (later.changed(event.key)) home.again(); });
let since = Date.now(), did = null;
setInterval(() => {
  if (!document.hidden && place.querySelector(".ok-directory-empty")) shown.readClients();
  const { done } = home.state();
  if (done !== did) { did = done; since = Date.now(); }
  if (document.hidden || Date.now() - since < HOME_REFRESH || document.querySelector(".ok-ask")) return;
  since = Date.now();
  home.fresh();
}, 10_000);
