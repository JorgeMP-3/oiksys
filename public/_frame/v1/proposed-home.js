// OikSys frame v1 · of which clients the agents of this person propose something to be known: a row in «Te toca» for each client, that opens its page,
// where each one is decided (docs/contracts/oiksys-proposed-texts-v1.md). No DOM here (tests/proposed-home.test.mjs): home-view.js draws it.
import { programName } from "./agents-model.js";
import { clientPageOf } from "./client-id.js";
import { row } from "./home-model.js";
import P from "./es-proposed.js";
import T from "./es-work.js";

const ALL = "/api/bff/v1/proposed-texts";

/** @param {{ page: string }} o  that of Clientes */
export function proposedRows(body, { page }) {
  if (body?.schema_version !== "oiksys.proposed-texts.v1" || !Array.isArray(body.clients)) throw Object.assign(new Error("proposed_invalid"), { status: 502 });
  return body.clients.map(({ client, waiting, program, at }) => row("proposed", client.id, "decision", { title: P.row.title(waiting, client.name), label: P.row.label, icon: "clients", at, waits: true,
    client: { id: client.id, name: client.name }, context: P.row.alone, proposal: { program: T.proposal.agent(programName(program, 60), true) }, href: `${clientPageOf(client.id, page)}&propuestas=1`, actions: ["open"] }));
}
export const readProposed = async (read, o) => proposedRows(await read(ALL), o);
