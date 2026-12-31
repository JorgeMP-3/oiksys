// OikSys frame v1 · what waits for this person: one read per source, each with its own permission, and the server says in
// the page which ones there are. Inicio lists them and Clientes says them beside each client, so the two say the same.
import { about, agentRows, applicationRows, clientRows, incomingReader, notificationRows, planeLink, problemRows, signalRows, taskRows } from "./home-model.js";
import { namePeople } from "./application-work.js";
import { parseAgentNotices } from "../../agent-notices.js";
import { answersRead, askedAsTheirs, readRequests } from "./requests.js";
import { toldOf } from "./withdrawn.js";
import { changesSeen, readChanges } from "./context-changes.js";
import { readUnconfirmed } from "./context-unconfirmed.js";
import { handedRows } from "./handed-in-home.js";
import { changeRows, PROPOSALS, rowsWithOwn } from "./proposals-model.js";
import { readProposed } from "./proposed-home.js";
import { readLeft } from "./left-home.js";

/**
 * @param {{ data: object, read: (url: string, options?: { timeout?: number }) => Promise<any>, pages: Record<string, string>, held?: () => string | null, kept?: (id: string) => boolean, store?: Storage | null, unsent?: { load: () => Promise<void>, get: (key: string) => string | null } }} o  `held`: the question where this person has just said something, and that is still open. `kept`: the answers that they have opened since the page is. `store`: where this browser keeps what they have already read, and null where there is no browser
 * @returns {{ sources: Record<string, (from?: string) => Promise<object[] & { next?: string }>> }}
 */
export function homeReads({ data, read, pages, held, kept, store, unsent = null }) {
  const link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace });
  const READS = {
    tasks: async () => taskRows(await read("/api/sections/plan"), { link, plane: data.workspace ? link(`/${encodeURIComponent(data.workspace)}/`) : null }),
    reception: incomingReader({ read, link }),
    signals: async () => signalRows(await read("/api/sections/paid"), { link }),
    notifications: async () => notificationRows(await read("/api/sections/notifications"), { link }),
    // With the `read` of the page, as the others: what is cut because they are leaving is not said to have failed.
    agents: async () => agentRows(parseAgentNotices(await read("/api/agentes/v2/notices?limit=20", { timeout: 10_000 }))),
    clients: async () => clientRows(await read("/api/inicio/avisos")),
    problems: async () => problemRows(await read("/api/problems/v1/home"), { page: pages.guias }),
    // What their agent prepared is not shown without what they have written over it: if that cannot be read, neither can this.
    changes: async () => { const [body] = await Promise.all([read(PROPOSALS), unsent?.load()]), rows = changeRows(body, data.time_zone); return unsent ? rowsWithOwn(rows, unsent) : rows; },
    // The panel of a question does not open without them either, so the list may be there before.
    requests: async () => {
      const rows = await readRequests(read, { me: data.person?.id ?? "", read: answersRead(data.person?.id ?? "", store).has, held, kept });
      if (!unsent || !rows.some(({ prepared }) => prepared)) return rows;
      await unsent.load().catch(() => {});
      return Object.assign(rows, rows.map((row) => askedAsTheirs(row, unsent)));
    },
    context: () => readChanges(read, { seen: changesSeen(data.person?.id ?? "", store).has }),
    unconfirmed: () => readUnconfirmed(read, { me: data.person?.id ?? "", page: pages.clients }),
    proposed: () => readProposed(read, { page: pages.clients }),
    left: () => readLeft(read),
    handed: async () => handedRows(await read("/api/bff/v1/handed-in")),
  };
  // The applications of the installation that send rows: the server says which ones, and where each is asked (oiksys-work-v1.md).
  for (const app of data.catalogue?.find((group) => group.id === "applications")?.items ?? []) if (app.home) READS["app:" + app.id] = async () => {
    const rows = applicationRows(await read(app.home), app);
    // An application may know a client only by its identifier, and a person always. The portal writes the names of those this
    // person sees: both are asked for at the same time.
    const { recent } = rows, unnamed = [...rows, ...recent].filter(({ client }) => client?.id && !client.name), people = namePeople(read, [...rows.map(({ shows }) => shows), ...recent]);
    if (unnamed.length) {
      const names = new Map((await read("/api/bff/v1/my-clients").catch(() => null))?.clients?.map(({ id, name }) => [id, name]));
      for (const one of unnamed) {
        const name = names.get(one.client.id);
        if (!name) continue;
        one.client.name = name;
        // The line under the title is where whose it is can be read, first as in every other row.
        if (one.context !== undefined && !one.context.includes(name)) one.context = [name, one.context].filter(Boolean).join(" · ");
      }
    }
    await people;
    // What was withdrawn is told once.
    const told = toldOf(data.person?.id ?? "", store);
    return Object.assign(rows.filter((one) => one.kind !== "withdrawn" || !told.has(one.key)), about(rows));
  };
  return { sources: Object.fromEntries((data.sources ?? []).filter((id) => Object.hasOwn(READS, id)).map((id) => [id, READS[id]])) };
}
