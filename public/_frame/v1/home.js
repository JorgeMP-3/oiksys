// OikSys frame v1 · Inicio: it reads the sources, keeps what the person does (home-state.js) and gives it to whoever
// draws it (home-view.js). Which sources there are, the server says it in the page.
import { data, session, read, send, drafts, band, returned, startFrame, PAGES } from "./work-frame.js";
import { createHome } from "./home-state.js";
import { agentRows, applicationRows, clientRows, countOf, doneRows, laterOf, notificationRows, ownPieceRows, pieceRows, planeLink, incomingReader, outcomeOf, sentRows, signalRows, taskRows, todoNoticeRows, todoRows } from "./home-model.js";
import { connectHref } from "./plane-link.js";
import { readAgentNotices } from "../../agent-notices.js";
import { mountHome } from "./home-view.js";
import { pageOfFragment } from "./menu-model.js";

// A link of the previous home named its section behind a fragment (/#plan…): it goes to the page of that section.
const moved = pageOfFragment(location.hash, PAGES);
if (moved) location.replace(moved);
startFrame({ own: () => home.found() });
// The application installed on a phone opens here: its service worker keeps the styles, scripts and icons that carry a
// fingerprint, so it opens at once, and nothing else (/sw.js). A browser tab does not need it.
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) navigator.serviceWorker?.register("/sw.js", { scope: "/" }).catch(() => { /* it opens without it */ });
const may = (what) => (data.can ?? []).includes(what);
const link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace });
let sheet = null;
const READS = {
  tasks: async () => taskRows(await read("/api/sections/plan"), { link }),
  // What is known of a piece before approving it comes with the pieces: without that source, nothing of Piezas is loaded.
  pieces: async () => {
    const [mine, all, own] = await Promise.all([read("/api/sections/studio?mine=1"), may("approve") ? read("/api/sections/studio") : null, import("./piece-sheet.js")]);
    sheet = own;
    return [...ownPieceRows(mine, { page: PAGES.pieces ?? PAGES.studio }).map((one) => ({ ...one, plane: link(one.plane) })), ...(all ? pieceRows(all, { link, approves: true }) : [])];
  },
  reception: incomingReader({ read, link }),
  signals: async () => signalRows(await read("/api/sections/paid"), { results: PAGES.results, pieces: PAGES.pieces ?? PAGES.studio }),
  notifications: async () => notificationRows(await read("/api/sections/notifications"), { link }),
  agents: async () => agentRows(await readAgentNotices()),
  clients: async () => clientRows(await read("/api/inicio/avisos")),
  // Theirs, what they are told about them, and what they gave to others.
  todos: async () => {
    const [own, sent] = await Promise.all(["", "?sent=1"].map((what) => read("/api/work/v1/todos" + what)));
    return [...todoRows(own), ...todoNoticeRows(own), ...sentRows(sent, data.person?.id)];
  },
};
const applications = data.catalogue?.find(group => group.id === "applications")?.items ?? [];
for (const app of applications) {
  if (app.home) READS["app:" + app.id] = async () => applicationRows(await read(app.home), app);
}
const sources = Object.fromEntries((data.sources ?? []).filter(id => Object.hasOwn(READS, id)).map(id => [id, READS[id]]));
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
const home = createHome({ sources, me: data.person?.id, writes: "todos" in sources && may("todos"), later: !may("later") ? undefined : () => read("/api/work/v1/later").then(laterOf), finished: !may("done") ? undefined : () => read("/api/work/v1/done").then(doneRows),
  outcome: !may("outcome") ? undefined : (key) => { const at = key.indexOf(":"); return read(`/api/work/v1/outcome?${new URLSearchParams({ source: key.slice(0, at), id: key.slice(at + 1) })}`).then(outcomeOf); }, send, address, drafts });

const top = band({ onView: (view) => home.go({ view }), onAction: () => home.go({ view: "mine", form: true }), onBack: () => home.go({ open: null }) });
const show = () => {
  const { view, open, form, together } = home.state(), lists = home.lists(), mine = countOf(lists);
  top.view(view, together ? { mine, arrived: lists.arrived.length, later: lists.later.length } : {});
  top.open(Boolean(open || form));
};
home.subscribe(show);
show();
top.offer("todos" in sources && may("todos"));
addEventListener("popstate", home.moved);
addEventListener("online", home.back);
home.start();
// Whether they can connect their account by themselves, only the session knows.
const NOTES = { choose_role: async () => {
  // Whoever has already said which one waits for it to be confirmed: they are not asked again.
  const { profile } = await read("/api/profile").catch(() => ({})), role = profile?.proposed_role && (await import("../../profile-model.js")).ROLES[profile.proposed_role];
  return role ? { id: "role_said", what: role } : { id: "choose_role", href: PAGES.perfil };
}, connect_plane: async () => ((await session()).plane_connectable === true ? { id: "connect_plane", href: connectHref("/auth/plane/connect") } : { id: "connect_ask" }) };
const notes = await Promise.all((data.notes ?? []).filter((id) => Object.hasOwn(NOTES, id)).map((id) => NOTES[id]().catch(() => null)));
const shown = mountHome(document.querySelector("[data-ok-home]"), { home, data, read, sheet: () => sheet, notes: notes.filter(Boolean) });
returned((sure) => Promise.all([home.fresh(sure), shown.again()]));
