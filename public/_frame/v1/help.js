// OikSys frame v1 · Ayuda (/next/guias/): the answers, the problems of the person and the news. What it remembers is in
// help-state.js, what each thing means in help-model.js, and help-view.js draws it.
import { band, data, drafts, read, returned, said, send, session, startFrame, PAGES, T as W } from "./work-frame.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { createHelp } from "./help-state.js";
import { addressOf, guidesFor, hasOf, MAP, meantBy, VIEWS } from "./help-model.js";
import { mountHelp } from "./help-view.js";
import T from "./es-help.js";

startFrame();
const place = document.querySelector("[data-ok-help]"), about = { ...JSON.parse(place.dataset.okHelp), kit: place.dataset.okKit ?? null }, news = JSON.parse(place.dataset.okNewsList);
const offered = Object.keys(VIEWS).filter((id) => (id === "news" ? news.length : id === "problems" ? about.issues : true));
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
// What follows the «#» in the addresses of before (a guide, a problem, the form) becomes part of this address.
const meant = meantBy(location.hash, location.search);
if (meant) address.replace(addressOf(location.search, { ver: meant.ver, abrir: meant.abrir, ...("tipo" in meant ? { tipo: meant.tipo } : {}) }));

const help = createHelp({ read, send, address, drafts, offered, projects: about.projects, done: said(() => help.state().done) });
const WORDS = { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona que administra" };
const clients = data.catalogue?.flatMap((group) => group.items).find((item) => item.id === "clients")?.label ?? "";
// An owner gives themselves a permission. Whoever administers asks somebody else who does; if nobody else does, nobody.
const own = data.can?.includes("own_permissions") === true, administers = data.catalogue?.some((group) => group.items.some((item) => item.id === "administration"));
// What is on this screen: a phone has the initials of the person and «Menú», where a computer has their name and «Menú completo».
const wide = matchMedia("(min-width: 60rem)");
const named = (who) => guidesFor(about, hasOf(data, about), { who, own, clients, all: about.wide ? W.frame.all : `«${W.frame.allShort}»`, me: about.wide ? T.me.name : T.me.initials, mine: W.home.views.mine, arrived: W.home.views.arrived });
about.wide = wide.matches;
let who = own ? null : administers ? W.clients.another : T.problems.anyone, guides = named(who);

// The page a person comes from, to say it with the problem: its name, never what was open in it.
const from = (() => { try { const { origin, pathname } = new URL(document.referrer); return origin === location.origin && pathname !== location.pathname ? (data.catalogue ?? []).flatMap((group) => group.items).find((item) => item.href.split("?")[0] === pathname)?.label ?? null : null; } catch { return null; } })();
const tell = (title, kind) => help.tell({ title, kind, page: from });

// «#admin»: to what waits to be shared, and without any, to who may tell and read them.
const toAdmin = (meant) => meant?.at === "admin" && (document.getElementById("ok-g-share") ?? document.getElementById("ok-g-people"))?.scrollIntoView();
const top = band({ onAction: () => tell(), onView: (view) => help.go({ ver: VIEWS[view], abrir: null, tipo: null, buscar: null }), onBack: () => help.go({ abrir: null }) });
const show = () => {
  const { view, open } = help.state();
  top.view(view, { problems: help.count() });
  top.open(Boolean(open));
  if (about.issues) top.offer(help.mayTell());
};
help.subscribe(show);
show();
addEventListener("popstate", help.moved);
addEventListener("hashchange", () => { const again = meantBy(location.hash, location.search); if (!again) return; help.go({ ver: again.ver, abrir: again.abrir }, { replace: true }); if (again.form) tell("", again.kind); toAdmin(again); });
const view = mountHelp(place, { help, about, news, data, guides: () => guides, who: () => who, tell, check: () => { learn({ asked: false }); ask(); }, pages: PAGES });
const learn = (what) => { Object.assign(about, what); guides = named(who); view.draw(); };
wide.addEventListener("change", () => learn({ wide: wide.matches }));
// Only the session says whether they may put their menu in order (oiksys-views.v1), create a token for their tools, where
// Mi perfil has a place for it, and invite somebody. Until then, or if it cannot be read, nobody is sent to do it.
// `asked`: whether it has said; `null`, that it could not be read.
const ask = () => session().then((own) => learn({ views: own.views === true, keys: about.tokens && own.capabilities?.personal_tokens === true, invitations: own.capabilities?.invitations === true, noInvitations: own.capabilities?.invitations !== true, asked: true })).catch(() => learn({ asked: null }));
ask();
// Loaded again while a problem was being written: the form is there with it, before anything is read.
if (about.issues && performance.getEntriesByType("navigation")[0]?.type === "reload") help.resume(from);
if (about.issues) returned(help.fresh);
if (about.issues) await help.load();
toAdmin(meant);
// A link to one place of the map, which was not there yet when the browser looked for it.
if (help.state().open === MAP && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
if (meant?.form && help.state().me?.createRepos.length) tell("", meant.kind);
// Who else administers, by name: until it is known, the sentence without names.
readAdministrators().then((names) => { const others = namedSentence("{who}", names.filter((name) => name !== data.person?.name), WORDS); if (others) { who = others; guides = named(who); view.draw(); } });
// A problem somebody has just shared shows without loading the page.
if (about.issues) setInterval(() => document.hidden || help.state().form || help.state().busy || help.load({ quiet: true }), 30_000);
