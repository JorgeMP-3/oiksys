// OikSys frame v1 · Inicio: it reads the sources, keeps what the person does (home-state.js) and gives it to whoever
// draws it (home-view.js). Which sources there are, the server says it in the page.
import { data, session, read, send, drafts, band, returned, startFrame, PAGES } from "./work-frame.js";
import { createHome } from "./home-state.js";
import { addressOf, countOf, doneRows, fromTray, outcomeOf, toClassify } from "./home-model.js";
import { homeReads } from "./home-reads.js";
import { connectHref } from "./plane-link.js";
import { mountHome } from "./home-view.js";
import { pageOfFragment } from "./menu-model.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { better } from "./better.js";
import T from "./es-work.js";

// A link of the previous home named its section behind a fragment (/#plan…): it goes to the page of that section.
const moved = pageOfFragment(location.hash, PAGES);
if (moved) location.replace(moved);
// Bandeja is here now, with each of its sections in its view.
const tray = fromTray(location.search, location.hash);
if (tray) history.replaceState(null, "", location.pathname + addressOf(location.search, tray) + (tray.view === "mine" ? "#por-clasificar" : ""));
startFrame({ own: () => home.found() });
// The application installed on a phone opens here: its service worker keeps the styles, scripts and icons that carry a
// fingerprint, so it opens at once, and nothing else (/sw.js). A browser tab does not need it.
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) navigator.serviceWorker?.register("/sw.js", { scope: "/" }).catch(() => { /* it opens without it */ });
const may = (what) => (data.can ?? []).includes(what);
const { sources, later } = homeReads({ data, read, pages: PAGES });
// What is known of a piece before approving it comes with the pieces: without that source, nothing of Piezas is loaded.
let sheet = null;
const { pieces } = sources;
if (pieces) sources.pieces = async () => { const [rows, own] = await Promise.all([pieces(), import("./piece-sheet.js")]); sheet = own; return rows; };
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
const home = createHome({ sources, me: data.person?.id, writes: "todos" in sources && may("todos"), later, finished: !may("done") ? undefined : () => read("/api/work/v1/done").then(doneRows),
  outcome: !may("outcome") ? undefined : (key) => { const at = key.indexOf(":"); return read(`/api/work/v1/outcome?${new URLSearchParams({ source: key.slice(0, at), id: key.slice(at + 1) })}`).then(outcomeOf); }, send, address, drafts });

const top = band({ onView: (view) => home.go({ view }), onAction: () => home.go({ view: "mine", form: true }), onBack: () => home.go({ open: null }) });
// How many there are of the one client that has been chosen, or null: the number of the tab is of what is in sight.
let chosen = null;
const show = () => {
  const { view, open, form, together } = home.state(), lists = home.lists(), beyond = home.beyond(), mine = countOf(lists);
  top.view(view, together ? { mine: chosen ?? mine + beyond.mine, arrived: lists.arrived.length + beyond.arrived, later: lists.later.length } : {});
  top.open(Boolean(open || form));
  // What is open is in the title, as in every page: the search offers it again (recent.js).
  if (better("find")) { const row = open && home.find(open); document.title = `${row ? `${row.title} · ` : ""}${T.titles.home} · OikSys`; }
};
home.subscribe(show);
show();
top.offer("todos" in sources && may("todos"));
addEventListener("popstate", home.moved);
addEventListener("online", home.back);
const started = home.start();
// Whom to ask, by their names; without them, the general words.
const administrators = () => readAdministrators().then((names) => namedSentence("{who}", names.filter((name) => name !== data.person?.name), T.clients.admins), () => null).then((who) => who ?? T.clients.anyone);
// Whether they can connect their account by themselves, only the session knows.
const NOTES = { choose_role: async () => {
  // Whoever has already said which one waits for it to be confirmed: they are not asked again.
  const { profile } = await read("/api/profile").catch(() => ({})), role = profile?.proposed_role && (await import("../../profile-model.js")).ROLES[profile.proposed_role];
  return role ? { id: "role_said", what: role } : { id: "choose_role", href: PAGES.perfil };
}, connect_plane: async () => ((await session()).plane_connectable === true ? { id: "connect_plane", href: connectHref("/auth/plane/connect") } : { id: "connect_ask", what: await administrators() }) };
const notes = await Promise.all((data.notes ?? []).filter((id) => Object.hasOwn(NOTES, id)).map((id) => NOTES[id]().catch(() => null)));
const place = document.querySelector("[data-ok-home]"), { okNewInterface: until, okNewGuide: guide } = place.dataset;
// The first days of the new interface: one line with the way to the written guide, until the person closes it.
if (until) await import("./new-interface.js").then(({ stillNew, closedBy, close }) => { const user = data.person; if (user?.id && stillNew(until) && !closedBy(user)) notes.unshift({ id: "new_interface", href: guide, close: () => close(user) }); }).catch(() => { /* Inicio works without it */ });
const shown = mountHome(place, { home, data, read, sheet: () => sheet, notes: notes.filter(Boolean), seen: tray?.seen, counted: (n) => { if (n !== chosen) { chosen = n; show(); } } });
// The conversations without a client had their own block in the previous home, and links that lead to it.
const pointed = () => { if (location.hash === "#por-clasificar") started.then(() => home.point(toClassify)); };
addEventListener("hashchange", pointed);
pointed();
returned((sure) => Promise.all([home.fresh(sure), shown.again()]));
