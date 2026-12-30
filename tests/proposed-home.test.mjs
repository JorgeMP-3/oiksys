// What the agents of a person propose of each client, in «Te toca» of Inicio (docs/contracts/oiksys-proposed-texts-v1.md), without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { proposedRows } from "../public/_frame/v1/proposed-home.js";
import { listsOf } from "../public/_frame/v1/home-model.js";

const BAKERY = "cl_25yckrke3ren8bd9sqg40k5fhm", HOTEL = "cl_00000000000000000000000001", SCHEMA = "oiksys.proposed-texts.v1", page = "/next/clientes/", at = "2026-12-30T17:40:00.000Z";
const body = { schema_version: SCHEMA, clients: [{ client: { id: BAKERY, name: "Obrador Lumbre" }, waiting: 8, program: "Claude Code", at }, { client: { id: HOTEL, name: "Hotel Cala Surna" }, waiting: 1, program: "Codex\u202e\u200b", at }] };

test("each client has one row, that opens its page, and says how many wait and who proposes them", () => {
  const rows = proposedRows(body, { page });
  assert.deepEqual(rows.map(({ key, title, href, waits, client, proposal, actions }) => ({ key, title, href, waits, client: client.name, agent: proposal.program, actions })), [
    { key: "proposed:" + BAKERY, title: "Tu agente propone ocho datos de Obrador Lumbre", href: `${page}?cliente=${BAKERY}&propuestas=1`, waits: true, client: "Obrador Lumbre", agent: "Agente · «Claude Code»", actions: ["open"] },
    { key: "proposed:" + HOTEL, title: "Tu agente propone un dato de Hotel Cala Surna", href: `${page}?cliente=${HOTEL}&propuestas=1`, waits: true, client: "Hotel Cala Surna", agent: "Agente · «Codex»", actions: ["open"] }]);
  const { mine } = listsOf(rows, { now: new Date(at), timeZone: "Europe/Madrid" });
  assert.deepEqual(mine.map(({ id, rows }) => [id, rows.length]), [["today", 2]], "they wait for this person, so they are of today");
});

test("nothing that was proposed is in the row, and an answer of another shape is not «nothing waits»", () => {
  assert.deepEqual(proposedRows({ schema_version: SCHEMA, clients: [] }, { page }), []);
  for (const wrong of [null, {}, { ...body, schema_version: "oiksys.proposed-texts.v2" }, { schema_version: SCHEMA }]) assert.throws(() => proposedRows(wrong, { page }), { status: 502 });
});
