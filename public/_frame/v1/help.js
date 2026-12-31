// OikSys frame v1 · Ayuda (/next/guias/): the answers, the problems of the person and the news. What it remembers is in
// help-state.js, what each thing means in help-model.js, and help-view.js draws it. The problems are the ones the portal keeps
// (problems-state.js, docs/contracts/oiksys-problems-v1.md) or, in an installation with Incidencias, the ones of that module.
import { band, data, drafts, LAST, read, returned, said, send, session, startFrame, PAGES, T as W } from "./work-frame.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { readDepartureSummary } from "./departure-programs.js";
import { createHelp } from "./help-state.js";
import { addressOf, guidesFor, hasOf, MAP, meantBy, placeOfPage, saidBy, VIEWS } from "./help-model.js";
import { mountHelp } from "./help-view.js";
import { createProblems } from "./problems-state.js";
import { deviceOf, UUID } from "./problems-model.js";
import { readPicture } from "./problems-picture.js";
import { createPeople } from "./people.js";
import T from "./es-help.js";

startFrame();
const place = document.querySelector("[data-ok-help]"), about = { ...JSON.parse(place.dataset.okHelp), kit: place.dataset.okKit ?? null }, news = JSON.parse(place.dataset.okNewsList);
// The frame's tabs follow the introduction on a phone, and sit above the list on a computer.
place.before(document.querySelector(".ok-views"));
const offered = Object.keys(VIEWS).filter((id) => id !== "news" || news.length), items = (data.catalogue ?? []).flatMap((group) => group.items);
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
// What follows the «#» in the addresses of before (a guide, a problem, the form) becomes part of this address.
const meant = meantBy(location.hash, location.search);
if (meant) address.replace(addressOf(location.search, { ver: meant.ver, abrir: meant.abrir, ...("tipo" in meant ? { tipo: meant.tipo } : {}) }));

const keeps = data.can?.includes("problems") === true, saying = said(() => (problems ?? help).state().done);
const help = createHelp({ read, send, address, drafts, offered, projects: about.projects, done: keeps ? null : saying });
const WORDS = { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona que administra" };
const clients = items.find((item) => item.id === "clients")?.label ?? "";
// An owner gives themselves a permission. Whoever administers asks somebody else who does; if nobody else does, nobody.
const own = data.can?.includes("own_permissions") === true, administers = items.some((item) => item.id === "administration");
// The way to search depends on the width of the frame.
const wide = matchMedia("(min-width: 60rem)");
const named = (who) => guidesFor(about, hasOf(data, about), { who, own, clients, all: W.frame.applications, me: T.me(data.person), mine: W.home.views.mine, arrived: W.home.views.arrived });
about.wide = wide.matches;
let who = own ? null : administers ? W.clients.another : T.problems.anyone, guides = named(who), reach = null;

// The last page this person was in before asking for help, to say it with the problem: its name, never what was open in it.
const from = placeOfPage(drafts.get(LAST), items);
const device = () => deviceOf({ agent: navigator.userAgent, touch: navigator.maxTouchPoints, width: innerWidth, height: innerHeight, installed: matchMedia("(display-mode: standalone)").matches }, T.device);
const problems = keeps ? createProblems({ read, send, drafts, me: data.person?.id, from: { page: from, device: device() }, draw: readPicture, done: saying, show: (id) => help.go({ ver: VIEWS.problems, abrir: id, buscar: null, tipo: null }) }) : null;
const tell = (title, kind) => (problems ? problems.tell({ title, kind: kind ?? "problem" }) : help.tell({ title, kind, page: from }));

// «#admin»: to what waits to be shared, and without any, to who may tell and read them.
const toAdmin = (meant) => meant?.at === "admin" && (document.getElementById("ok-g-share") ?? document.getElementById("ok-g-people"))?.scrollIntoView();
const top = band({ onAction: () => tell(view.unanswered()), onView: (view) => help.go({ ver: VIEWS[view], abrir: null, tipo: null, buscar: null }), onBack: () => help.go({ abrir: null }) });
const show = () => {
  const { view, open } = help.state();
  const fresh = problems?.state().list.items.filter(one => one.unread && one.kind !== "tool").length;
  top.view(view, { problems: (problems ?? help).count(), problemUpdate: fresh ? W.frame.problemNews(fresh) : "" });
  top.open(Boolean(open));
  top.offer((problems ?? help).mayTell());
};
help.subscribe(show);
problems?.subscribe(show);
show();
// Each one has an address of its own. What has just been done is not said any more in another view.
let opened = null;
const follow = () => {
  const { view, open } = help.state(), id = view === "problems" && UUID.test(open ?? "") ? open : null;
  if (view !== "problems") problems.dismiss();
  if (id !== opened) { opened = id; problems.open(id); }
};
if (problems) { help.subscribe(follow); follow(); }
addEventListener("popstate", help.moved);
addEventListener("hashchange", () => { const again = meantBy(location.hash, location.search); if (!again) return; help.go({ ver: again.ver, abrir: again.abrir }, { replace: true }); if (again.form) tell("", again.kind); toAdmin(again); });
const portraits = createPeople({ read });
const view = mountHelp(place, { help, problems, portraits, about, news, data, guides: () => guides, who: () => who, reach: () => reach, tell, check: () => { learn({ asked: false }); ask(); }, pages: PAGES });
portraits.subscribe(view.draw);
const learn = (what) => { Object.assign(about, what); guides = named(who); view.draw(); };
wide.addEventListener("change", () => learn({ wide: wide.matches }));
if (administers) {
  let reading;
  const departure = () => {
    const { view, open } = help.state();
    if (view !== "guides" || open !== "baja") { reading = null; return; }
    if (reading) return;
    const task = reading = readDepartureSummary(read);
    task.then(summary => { if (reading === task) learn({ departure: summary }); });
  };
  help.subscribe(departure);
  returned(() => { reading = null; departure(); });
  departure();
}
// Only the session says whether they may put their menu in order (oiksys-views.v1), create a token for their tools, where
// Mi perfil has a place for it, invite somebody, and connect an agent. Until then, or if it cannot be read, nobody is sent to do it.
// `asked`: whether it has said; `null`, that it could not be read.
const ask = () => session().then((own) => learn({ ...saidBy(own, about), asked: true })).catch(() => learn({ asked: null }));
ask();
// Loaded again while a problem was being written: the form is there with it, before anything is read.
const reloaded = performance.getEntriesByType("navigation")[0]?.type === "reload";
if (problems) {
  if (reloaded) problems.resume();
  if (meant?.form) tell("", meant.kind);
  returned(problems.again);
  await problems.load();
} else if (about.issues) {
  if (reloaded) help.resume(from);
  returned(help.fresh);
  await help.load();
}
toAdmin(meant);
// A link to one place of the map, which was not there yet when the browser looked for it.
if (help.state().open === MAP && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
if (!problems && meant?.form && help.state().me?.createRepos.length) tell("", meant.kind);
// Who else administers, by name: until it is known, the sentence without names.
readAdministrators().then((names) => {
  const others = names.filter((name) => name !== data.person?.name), sentence = namedSentence("{who}", others, WORDS);
  if (sentence) { who = sentence; guides = named(who); }
  // A problem reaches all of them, and not one or another.
  if (names.length) reach = others;
  view.draw();
});
// What somebody has just told, answered or shared shows without loading the page.
if (problems) setInterval(() => document.hidden || problems.again(), 30_000);
else if (about.issues) setInterval(() => document.hidden || help.state().form || help.state().busy || help.load({ quiet: true }), 30_000);
