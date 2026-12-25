// OikSys frame v1 · Inicio: it reads the sources, keeps what the person does (home-state.js) and gives it to whoever
// draws it (interface/home.jsx, built as app/home.js). Which sources there are, the server says it in the page.
import { data, session, csrf, drafts, band, startFrame, PAGES } from "./work-frame.js";
import { read } from "./dom.js";
import { createHome } from "./home-state.js";
import { agentRows, clientRows, laterOf, notificationRows, pieceRows, planeLink, receptionRows, signalRows, taskRows, todoRows } from "./home-model.js";
import { sender } from "./work-actions.js";
import { connectHref } from "./plane-link.js";
import { readAgentNotices } from "../../agent-notices.js";

// The kit takes its time to start, more in a phone: the reads do not wait for it (the page already asks for its files).
const drawing = import("./app/home.js");
startFrame();
const may = (what) => (data.can ?? []).includes(what);
const link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace });
const READS = {
  tasks: async () => taskRows(await read("/api/sections/plan"), { link }),
  pieces: async () => pieceRows(await read("/api/sections/studio"), { link, approves: may("approve") }),
  reception: async (from) => receptionRows(await read("/api/reception/v1/summary" + (from ? "?cursor=" + encodeURIComponent(from) : ""))),
  signals: async () => signalRows(await read("/api/sections/paid"), { results: PAGES.results, pieces: PAGES.pieces ?? PAGES.studio }),
  notifications: async () => notificationRows(await read("/api/sections/notifications"), { link }),
  agents: async () => agentRows(await readAgentNotices()),
  clients: async () => clientRows(await read("/api/inicio/avisos")),
  todos: async () => todoRows(await read("/api/work/v1/todos")),
};
const sources = Object.fromEntries(Object.entries(READS).filter(([id]) => (data.sources ?? []).includes(id)));
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
const home = createHome({ sources, later: !may("later") ? undefined : () => read("/api/work/v1/later").then(laterOf), send: sender(csrf), address, drafts });

const top = band({ onView: (view) => home.go({ view }), onAction: () => home.go({ view: "mine", form: true }), onBack: () => home.go({ open: null }) });
const show = () => {
  const { view, open, form, together } = home.state(), lists = home.lists(), mine = lists.mine.reduce((sum, group) => sum + group.rows.length, 0);
  top.view(view, together ? { mine, arrived: lists.arrived.length, later: lists.later.length } : {});
  top.open(Boolean(open || form));
};
home.subscribe(show);
show();
top.offer("todos" in sources && may("todos"));
addEventListener("popstate", home.moved);
home.start();
// Whether they can connect their account by themselves, only the session knows.
const NOTES = { choose_role: async () => ({ id: "choose_role", href: PAGES.perfil }), connect_plane: async () => ((await session()).plane_connectable === true ? { id: "connect_plane", href: connectHref("/auth/plane/connect") } : { id: "connect_ask" }) };
const notes = await Promise.all((data.notes ?? []).filter((id) => Object.hasOwn(NOTES, id)).map((id) => NOTES[id]().catch(() => null)));
(await drawing).mountHome(document.querySelector("[data-ok-home]"), { home, data, read, send: sender(csrf), notes: notes.filter(Boolean) });
