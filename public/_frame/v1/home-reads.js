// OikSys frame v1 · what waits for this person: one read per source, each with its own permission, and the server says in
// the page which ones there are. Inicio lists them and Clientes says them beside each client, so the two say the same.
import { about, proposalRows, agentRows, applicationRows, clientRows, incomingReader, notificationRows, pieceRows, planeLink, problemRows, signalRows, taskRows } from "./home-model.js";
import { parseAgentNotices } from "../../agent-notices.js";
import { answersRead, readRequests } from "./requests.js";
import { changesSeen, readChanges } from "./context-changes.js";
import { readUnconfirmed } from "./context-unconfirmed.js";
import { handedRows } from "./handed-in-home.js";

/**
 * @param {{ data: object, read: (url: string, options?: { timeout?: number }) => Promise<any>, pages: Record<string, string> }} o
 * @returns {{ sources: Record<string, (from?: string) => Promise<object[] & { next?: string }>> }}
 */
export function homeReads({ data, read, pages }) {
  const may = (what) => (data.can ?? []).includes(what), link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace });
  // A signal opens its own list in Resumen, which whoever reads /api/sections/paid can open. It leads to Piezas and to
  // Resultados once those pages open with that permission alone.
  const inSummary = (id) => `${pages.paid}#ok-b-${id}`;
  const READS = {
    tasks: async () => taskRows(await read("/api/sections/plan"), { link, plane: data.workspace ? link(`/${encodeURIComponent(data.workspace)}/`) : null }),
    pieces: async () => {
      const all = await read("/api/sections/studio"), approves = may("approve");
      // The list comes by pages, and Inicio reads the first one: the rest is in Piezas, and it says so.
      return Object.assign(pieceRows(all, { link, approves }), about({ more: approves && all.next_cursor?.to_review ? [{ id: "pieces", href: pages.studio }] : [] }));
    },
    reception: incomingReader({ read, link }),
    signals: async () => signalRows(await read("/api/sections/paid"), { offers: inSummary("offer_alerts"), ads: inSummary("alerts"), ready: inSummary("ready"), link }),
    notifications: async () => notificationRows(await read("/api/sections/notifications"), { link }),
    // With the `read` of the page, as the others: what is cut because they are leaving is not said to have failed.
    agents: async () => agentRows(parseAgentNotices(await read("/api/agentes/v2/notices?limit=20", { timeout: 10_000 }))),
    clients: async () => clientRows(await read("/api/inicio/avisos")),
    problems: async () => problemRows(await read("/api/problems/v1/home"), { page: pages.guias }),
    proposals: async () => proposalRows(await read("/api/bff/v1/task-proposals")),
    requests: () => readRequests(read, { me: data.person?.id ?? "", read: answersRead(data.person?.id ?? "").has }),
    context: () => readChanges(read, { seen: changesSeen(data.person?.id ?? "").has }),
    unconfirmed: () => readUnconfirmed(read, { me: data.person?.id ?? "", page: pages.clients }),
    handed: async () => handedRows(await read("/api/bff/v1/handed-in")),
  };
  // The applications of the installation that send rows: the server says which ones, and where each is asked (oiksys-work-v1.md).
  for (const app of data.catalogue?.find((group) => group.id === "applications")?.items ?? []) if (app.home) READS["app:" + app.id] = async () => {
    const rows = applicationRows(await read(app.home), app);
    // An application may know a client only by its identifier. The portal writes the names of those this person sees.
    const unnamed = rows.filter(({ client }) => client?.id && !client.name);
    if (unnamed.length) {
      const names = new Map((await read("/api/bff/v1/my-clients").catch(() => null))?.clients?.map(({ id, name }) => [id, name]));
      for (const one of unnamed) {
        const name = names.get(one.client.id);
        if (!name) continue;
        one.client.name = name;
        // The line under the title is where whose it is can be read, first as in every other row.
        if (!one.context.includes(name)) one.context = [name, one.context].filter(Boolean).join(" · ");
      }
    }
    return rows;
  };
  return { sources: Object.fromEntries((data.sources ?? []).filter((id) => Object.hasOwn(READS, id)).map((id) => [id, READS[id]])) };
}
