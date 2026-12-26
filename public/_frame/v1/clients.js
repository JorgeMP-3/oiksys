// OikSys frame v1 · Clientes: the list of the person's clients and, with ?cliente=<cl_…>, one of them beside it. What it
// reads is in clients-reads.js, what it remembers in clients-state.js, and clients-view.js draws it.
import { data, session, read, send, drafts, band, returned, half, startFrame, PAGES, T } from "./work-frame.js";
import { createClients } from "./clients-state.js";
import { clientReads } from "./clients-reads.js";
import { homeReads } from "./home-reads.js";
import { planeLink } from "./work-model.js";
import { connectHref } from "./plane-link.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { mountClients } from "./clients-view.js";
import { better } from "./better.js";

startFrame();
const may = (what) => (data.can ?? []).includes(what), blocks = (data.blocks ?? []).flatMap((block) => (block.id === "ads" ? [block, { ...block, id: "attention" }] : [block])), has = (id) => blocks.some((block) => block.id === id);
const at = (query) => location.pathname + (query === "?" ? "" : query);
const address = { search: () => location.search, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) };
// The notices of the agents are of no client.
const work = homeReads({ data, read, pages: PAGES });
delete work.sources.agents;
const reads = clientReads({ read, blocks, work, link: (href) => planeLink(href, { plane: data.plane, workspace: data.workspace }), session: { installed: { plane: Boolean(data.plane) }, plane_connected: !(data.notes ?? []).includes("connect_plane") } });
const clients = createClients({ reads, blocks, send, address, drafts, figures: has("ads") });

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
returned(clients.fresh);
clients.start();
const asksNew = better("find") && may("clients") && new URLSearchParams(location.search).get("nuevo") === "1";
if (asksNew) address.replace("?");
mountClients(document.querySelector("[data-ok-clients]"), { clients, data, blocks, costs: reads.costs, manages: may("clients"),
  // Nobody asks themselves.
  administrators: async () => namedSentence("{who}", (await readAdministrators()).filter((name) => name !== data.person?.name), T.clients.admins),
  // Whether they can connect their account by themselves, only the session knows.
  connect: async () => ((await session()).plane_connectable === true ? connectHref("/auth/plane/connect") : null) });
// From the search box: the form is there at once, as when its button is pressed.
if (asksNew) clients.ask("create");
if (may("clients")) half("client", () => { const { form } = clients.state(); return form?.kind === "create" && form.name.trim() && { name: form.name }; }, ({ name }) => { clients.ask("create"); clients.type(name); });
