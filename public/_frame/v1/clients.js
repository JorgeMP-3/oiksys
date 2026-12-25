// OikSys frame v1 · Clientes: the list of the person's clients and, with ?cliente=<cl_…>, one of them beside it. What it
// reads is in clients-reads.js, what it remembers in clients-state.js, and interface/clients.jsx (app/clients.js) draws it.
import { data, csrf, band, startFrame, T } from "./work-frame.js";
import { read } from "./dom.js";
import { createClients } from "./clients-state.js";
import { clientReads } from "./clients-reads.js";
import { planeLink } from "./work-model.js";
import { sender } from "./work-actions.js";

// The kit takes its time to start, more in a phone: the reads do not wait for it (the page already asks for its files).
const drawing = import("./app/clients.js");
startFrame();
const may = (what) => (data.can ?? []).includes(what), blocks = data.blocks ?? [], has = (id) => blocks.some((block) => block.id === id);
const at = (query) => location.pathname + (query === "?" ? "" : query);
const address = { search: () => location.search, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) };
const reads = clientReads({ read, link: (href) => planeLink(href, { plane: data.plane, workspace: data.workspace }), session: { installed: { plane: Boolean(data.plane) }, plane_connected: !(data.notes ?? []).includes("connect_plane") } });
const clients = createClients({ reads, blocks, send: sender(csrf), address, beside: { figures: has("ads"), todos: has("todos") } });

const top = band({ onAction: () => clients.ask("create"), onBack: () => clients.open(null) });
const show = () => {
  const { list, chosen } = clients.state(), one = clients.client();
  top.count(list.kind === "ready" ? list.clients.length : null);
  top.open(chosen.kind !== "list");
  document.title = one ? `${one.name} · ${T.titles.clients} · OikSys` : `${T.titles.clients} · OikSys`;
};
clients.subscribe(show);
show();
top.offer(may("clients"));
addEventListener("popstate", clients.moved);
clients.start();
(await drawing).mountClients(document.querySelector("[data-ok-clients]"), { clients, data, blocks, costs: reads.costs, manages: may("clients") });
