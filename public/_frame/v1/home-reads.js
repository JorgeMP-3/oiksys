// OikSys frame v1 · what waits for this person: one read per source, each with its own permission, and the server says in
// the page which ones there are. Inicio lists them and Clientes says them beside each client, so the two say the same.
import { agentRows, clientRows, incomingReader, notificationRows, pieceRows, planeLink, signalRows, taskRows } from "./home-model.js";
import { readAgentNotices } from "../../agent-notices.js";

/**
 * @param {{ data: object, read: (url: string) => Promise<any>, pages: Record<string, string> }} o
 * @returns {{ sources: Record<string, (from?: string) => Promise<object[] & { next?: string }>> }}
 */
export function homeReads({ data, read, pages }) {
  const may = (what) => (data.can ?? []).includes(what), link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace });
  const READS = {
    tasks: async () => taskRows(await read("/api/sections/plan"), { link }),
    pieces: async () => pieceRows(await read("/api/sections/studio"), { link, approves: may("approve") }),
    reception: incomingReader({ read, link }),
    signals: async () => signalRows(await read("/api/sections/paid"), { results: pages.results, pieces: pages.studio }),
    notifications: async () => notificationRows(await read("/api/sections/notifications"), { link }),
    agents: async () => agentRows(await readAgentNotices()),
    clients: async () => clientRows(await read("/api/inicio/avisos")),
  };
  return { sources: Object.fromEntries((data.sources ?? []).filter((id) => Object.hasOwn(READS, id)).map((id) => [id, READS[id]])) };
}
