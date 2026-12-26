// OikSys frame v1 · Ayuda (/next/guias/): the answers, the problems of the person and the news. What it remembers is in
// help-state.js, what each thing means in help-model.js, and help-view.js draws it. The problems are of OikSys itself
// (problems-state.js, docs/contracts/oiksys-problems-v1.md), and Incidencias, where it is installed, is one step inside. With
// a server that does not keep them, they are the ones of Incidencias, and without either there are none.
import { band, data, drafts, LAST, read, send, startFrame, PAGES, T as W } from "./work-frame.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { createHelp } from "./help-state.js";
import { addressOf, guidesFor, hasOf, MAP, meantBy, placeOfPage, VIEWS } from "./help-model.js";
import { mountHelp } from "./help-view.js";
import { createProblems } from "./problems-state.js";
import { deviceOf, UUID } from "./problems-model.js";
import { readPicture } from "./problems-picture.js";
import T from "./es-help.js";

startFrame();
const place = document.querySelector("[data-ok-help]"), about = { ...JSON.parse(place.dataset.okHelp), kit: place.dataset.okKit ?? null }, news = JSON.parse(place.dataset.okNewsList);
const keeps = (data.can ?? []).includes("problems");
const offered = Object.keys(VIEWS).filter((id) => (id === "news" ? news.length : id !== "problems" || keeps || about.issues));
for (const view of document.querySelectorAll("[data-ok-view]")) if (!offered.includes(view.dataset.okView)) view.remove();
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
// What follows the «#» in the addresses of before (a guide, a problem, the form) becomes part of this address.
// Who may tell and read them is of Incidencias, one step inside when OikSys keeps its own.
const placed = ({ ver, abrir, at, ...more }) => ({ ver, abrir, ...("tipo" in more ? { tipo: more.tipo } : {}), ...(at === "admin" && keeps && about.issues ? { tipo: "incidencias" } : {}) });
const meant = meantBy(location.hash, location.search);
if (meant) address.replace(addressOf(location.search, placed(meant)));

const help = createHelp({ read, send, address, drafts, offered, projects: about.projects });
const WORDS = { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona que administra" };
const clients = data.catalogue?.flatMap((group) => group.items).find((item) => item.id === "clients")?.label ?? "";
const named = (who) => guidesFor(about, hasOf(data, about), { who, clients, all: W.frame.all, mine: W.home.views.mine, arrived: W.home.views.arrived });
let who = T.problems.anyone, guides = named(who), reach = null;

// The last page this person was in before asking for help, to say it with the problem: its name, never what was open in it.
const from = placeOfPage(drafts.get(LAST), (data.catalogue ?? []).flatMap((group) => group.items));
const device = () => deviceOf({ agent: navigator.userAgent, touch: navigator.maxTouchPoints, width: innerWidth, height: innerHeight, installed: matchMedia("(display-mode: standalone)").matches }, T.device);
const problems = keeps ? createProblems({ read, send, drafts, me: data.person?.id, from: { page: from, device: device() }, draw: readPicture, show: (id) => help.go({ ver: VIEWS.problems, abrir: id, buscar: null, tipo: null }) }) : null;
const tell = (title, kind) => (problems ? problems.tell({ title, kind: kind ?? "problem" }) : help.tell({ title, kind, page: from }));

// «#admin»: to what waits to be shared, and without any, to who may tell and read them.
const toAdmin = (meant) => meant?.at === "admin" && (document.getElementById("ok-g-share") ?? document.getElementById("ok-g-people"))?.scrollIntoView();
const top = band({ onAction: () => tell(), onView: (view) => help.go({ ver: VIEWS[view], abrir: null, tipo: null, buscar: null }), onBack: () => help.go({ abrir: null }) });
const show = () => {
  const { view, open } = help.state();
  top.view(view, { problems: problems ? problems.count() : help.count() });
  top.open(Boolean(open));
  top.offer(offered.includes("problems") && (problems ?? help).mayTell());
  // What only the examples do has the dots, there too.
  document.querySelector("[data-ok-action] > span").classList.toggle("ok-needs", problems?.state().list.trial === true);
};
help.subscribe(show);
problems?.subscribe(show);
show();
// One of them has an address of its own, as those of Incidencias have.
let opened = null;
const follow = () => { const { view, open } = help.state(), id = view === "problems" && UUID.test(open ?? "") ? open : null; if (id !== opened) { opened = id; problems.open(id); } };
if (problems) { help.subscribe(follow); follow(); }
addEventListener("popstate", help.moved);
addEventListener("hashchange", () => { const again = meantBy(location.hash, location.search); if (!again) return; help.go(placed(again), { replace: true }); if (again.form) tell("", again.kind); toAdmin(again); });
const view = mountHelp(place, { help, problems, about, news, data, guides: () => guides, who: () => who, reach: () => reach, tell, pages: PAGES });
// With OikSys keeping them, the form does not wait for Incidencias.
if (problems) { problems.load(); if (meant?.form) tell("", meant.kind); }
if (about.issues) await help.load();
toAdmin(meant);
// A link to one place of the map, which was not there yet when the browser looked for it.
if (help.state().open === MAP && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
if (!problems && meant?.form && help.state().me?.createRepos.length) tell("", meant.kind);
// Who else administers, by name: until it is known, the sentence without names.
readAdministrators().then((names) => {
  const others = names.filter((name) => name !== data.person?.name), said = namedSentence("{who}", others, WORDS);
  if (said) { who = said; guides = named(who); }
  // A problem reaches all of them, and not one or another.
  if (names.length) reach = others;
  view.draw();
});
// What somebody has just told, answered or solved shows without loading the page.
const again = () => {
  if (document.hidden) return;
  if (problems && !problems.state().busy && !problems.state().form?.sending && !problems.state().reply?.sending) { problems.load({ quiet: true }); if (opened) problems.open(opened); }
  if (about.issues && !help.state().form && !help.state().busy) help.load({ quiet: true });
};
document.addEventListener("visibilitychange", again);
setInterval(again, 30_000);
