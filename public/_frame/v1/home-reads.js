// OikSys frame v1 · what waits for this person: one read per source, each with its own permission, and the server says in
// the page which ones there are. Inicio lists them and Clientes says them beside each client, so the two say the same.
import { about, agentRows, applicationRows, clientRows, incomingReader, laterOf, notificationRows, pieceRows, planeLink, sentRows, signalRows, taskRows, todoNoticeRows, todoRows } from "./home-model.js";
import { readAgentNotices } from "../../agent-notices.js";

/**
 * @param {{ data: object, read: (url: string) => Promise<any>, pages: Record<string, string> }} o
 * @returns {{ sources: Record<string, (from?: string) => Promise<object[] & { next?: string }>>, later?: () => Promise<Map<string, string>> }}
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
    agents: async () => agentRows(await readAgentNotices()),
    clients: async () => clientRows(await read("/api/inicio/avisos")),
    // Theirs, what they are told about them, and what they gave to others.
    todos: async () => {
      const [own, sent] = await Promise.all(["", "?sent=1"].map((what) => read("/api/work/v1/todos" + what)));
      return [...todoRows(own), ...todoNoticeRows(own), ...sentRows(sent, data.person?.id)];
    },
  };
  // The applications of the installation that send rows: the server says which ones, and where each is asked (oiksys-work-v1.md).
  for (const app of data.catalogue?.find((group) => group.id === "applications")?.items ?? []) if (app.home) READS["app:" + app.id] = async () => {
    const rows = applicationRows(await read(app.home), app), tell = (list, what) => list.length && console.warn(`oiksys-work.v1: ${list.length} items of ${app.home} ${what}. ${list.slice(0, 20).join("; ")}${list.length > 20 ? "…" : ""}`);
    // The page tells the person that something is missing, and here whoever programs it finds what.
    tell(rows.wrong, "are not shown");
    tell(rows.stray, "do not say well of which client they are");
    return rows;
  };
  // Where nothing can be put off, no row offers it.
  const now = (rows) => Object.assign(rows.map((row) => ({ ...row, actions: row.actions.filter((one) => one !== "later") })), about(rows));
  return { sources: Object.fromEntries((data.sources ?? []).filter((id) => Object.hasOwn(READS, id)).map((id) => [id, may("later") ? READS[id] : async (from) => now(await READS[id](from))])),
    later: may("later") ? async () => laterOf(await read("/api/work/v1/later")) : undefined };
}
