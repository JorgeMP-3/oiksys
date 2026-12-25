// OikSys frame v1 · Ayuda (/next/guias/): the answers, the problems of the person and the news. What it remembers is in
// help-state.js, what each thing means in help-model.js, and help-view.js draws it.
import { band, data, drafts, read, send, startFrame, PAGES, T as W } from "./work-frame.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { createHelp } from "./help-state.js";
import { simulated } from "./work-actions.js";
import { addressOf, guidesFor, hasOf, meantBy, VIEWS } from "./help-model.js";
import { mountHelp } from "./help-view.js";
import T from "./es-help.js";

startFrame();
const place = document.querySelector("[data-ok-help]"), about = JSON.parse(place.dataset.okHelp), news = JSON.parse(place.dataset.okNewsList);
// Without Incidencias nobody keeps the problems: telling one is only there where a server simulates it.
about.problems = about.issues || simulated("problems");
const offered = Object.keys(VIEWS).filter((id) => (id === "news" ? news.length : id !== "problems" || about.problems));
if (about.problems) for (const one of document.querySelectorAll('.ok-views, [data-ok-view="problems"]')) one.hidden = false;
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
// What follows the «#» in the addresses of before (a guide, a problem, the form) becomes part of this address.
const meant = meantBy(location.hash);
if (meant) address.replace(addressOf(location.search, { ver: meant.ver, abrir: meant.abrir }));

const help = createHelp({ read, send, address, drafts, offered, projects: about.projects, installed: about.issues });
const WORDS = { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona que administra" };
const clients = data.catalogue?.flatMap((group) => group.items).find((item) => item.id === "clients")?.label ?? "";
const named = (who) => guidesFor(about, hasOf(data, about), { who, clients, all: W.frame.all, mine: W.home.views.mine, arrived: W.home.views.arrived });
let who = T.problems.anyone, guides = named(who);

// The page a person comes from, to say it with the problem: its name, never what was open in it.
const from = (() => { try { const { origin, pathname } = new URL(document.referrer); return origin === location.origin && pathname !== location.pathname ? (data.catalogue ?? []).flatMap((group) => group.items).find((item) => item.href.split("?")[0] === pathname)?.label ?? null : null; } catch { return null; } })();
const tell = (title, kind) => help.tell({ title, kind, page: from });

const top = band({ onAction: () => tell(), onView: (view) => help.go({ ver: VIEWS[view], abrir: null, tipo: null, buscar: null }), onBack: () => help.go({ abrir: null }) });
const show = () => {
  const { view, open, me } = help.state();
  top.view(view, { problems: help.count() });
  top.open(Boolean(open));
  // Who may only read them has no button; until it is known, it is there and the server decides.
  top.offer(about.problems && (!me || me.createRepos.length > 0));
};
if (!about.issues) document.querySelector("[data-ok-action] > span").classList.add("ok-needs");
help.subscribe(show);
show();
addEventListener("popstate", help.moved);
addEventListener("hashchange", () => { const again = meantBy(location.hash); if (!again) return; help.go({ ver: again.ver, abrir: again.abrir }, { replace: true }); if (again.form) tell("", again.kind); });
const view = mountHelp(place, { help, about, news, data, guides: () => guides, who: () => who, tell, pages: PAGES });
if (about.problems) await help.load();
if (meant?.form && help.state().me?.createRepos.length) tell("", meant.kind);
// Who else administers, by name: until it is known, the sentence without names.
readAdministrators().then((names) => { const said = namedSentence("{who}", names.filter((name) => name !== data.person?.name), WORDS); if (said) { who = said; guides = named(who); view.draw(); } });
// A problem somebody has just shared, or solved, shows without loading the page.
const again = () => !about.problems || document.hidden || help.state().form || help.state().busy || help.load({ quiet: true });
document.addEventListener("visibilitychange", again);
setInterval(again, 30_000);
