// OikSys frame v1 · what waits for this person: one read per source, each with its own permission, and the server says in
// the page which ones there are. Inicio lists them and Clientes says them beside each client, so the two say the same.
import { about, agentRows, applicationRows, clientRows, incomingReader, laterOf, notificationRows, ownPieceRows, pieceRows, planeLink, problemRows, sentRows, signalRows, taskRows, todoNoticeRows, todoRows } from "./home-model.js";
import { readAgentNotices } from "../../agent-notices.js";

/**
 * @param {{ data: object, read: (url: string) => Promise<any>, pages: Record<string, string> }} o
 * @returns {{ sources: Record<string, (from?: string) => Promise<object[] & { next?: string }>>, later?: () => Promise<Map<string, string>> }}
 */
export function homeReads({ data, read, pages }) {
  const may = (what) => (data.can ?? []).includes(what), link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace }), pieces = pages.pieces ?? pages.studio;
  const READS = {
    tasks: async () => taskRows(await read("/api/sections/plan"), { link, plane: data.workspace ? link(`/${encodeURIComponent(data.workspace)}/`) : null }),
    pieces: async () => {
      const [mine, all] = await Promise.all([read("/api/sections/studio?mine=1"), may("approve") ? read("/api/sections/studio") : null]);
      // Each list comes by pages, and Inicio reads the first one: the rest is in Piezas, and it says so.
      return Object.assign([...ownPieceRows(mine, { page: pieces }).map((one) => ({ ...one, plane: link(one.plane) })), ...(all ? pieceRows(all, { link, approves: true }) : [])],
        about({ more: mine.next_cursor?.pending || all?.next_cursor?.to_review ? [{ id: "pieces", href: pieces }] : [] }));
    },
    reception: incomingReader({ read, link }),
    signals: async () => signalRows(await read("/api/sections/paid"), { results: pages.results, pieces, link }),
    notifications: async () => notificationRows(await read("/api/sections/notifications"), { link }),
    agents: async () => agentRows(await readAgentNotices()),
    clients: async () => clientRows(await read("/api/inicio/avisos")),
    problems: async () => problemRows(await read("/api/problems/v1/home"), { page: pages.guias }),
    // Theirs, what they are told about them, and what they gave to others.
    todos: async () => {
      const [own, sent] = await Promise.all(["", "?sent=1"].map((what) => read("/api/work/v1/todos" + what)));
      return [...todoRows(own), ...todoNoticeRows(own), ...sentRows(sent, data.person?.id)];
    },
  };
  for (const app of data.catalogue?.find((group) => group.id === "applications")?.items ?? []) if (app.home) READS["app:" + app.id] = async () => {
    const rows = applicationRows(await read(app.home), app), tell = (list, what) => list.length && console.warn(`oiksys-work.v1: ${list.length} items of ${app.home} ${what}. ${list.slice(0, 20).join("; ")}${list.length > 20 ? "…" : ""}`);
    // The page tells the person that something is missing, and here whoever programs it finds what.
    tell(rows.wrong, "are not shown");
    tell(rows.stray, "do not say well of which client they are");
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
  // Where nothing can be put off, no row offers it.
  const now = (rows) => Object.assign(rows.map((row) => ({ ...row, actions: row.actions.filter((one) => one !== "later") })), about(rows));
  return { sources: Object.fromEntries((data.sources ?? []).filter((id) => Object.hasOwn(READS, id)).map((id) => [id, may("later") ? READS[id] : async (from) => now(await READS[id](from))])),
    later: may("later") ? async () => laterOf(await read("/api/work/v1/later")) : undefined };
}
