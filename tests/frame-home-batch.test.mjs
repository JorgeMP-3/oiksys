import assert from "node:assert/strict";
import test from "node:test";
import { adsBlock, batchAnswers, batchMissing } from "../public/_frame/v1/inicio-model.js";

const CLIENTS = [{ id: "a", name: "Cliente A", wall_enabled: true }, { id: "b", name: "Cliente B", wall_enabled: true }, { id: "c", name: "Cliente C", wall_enabled: true }, { id: "off", name: "Sin muro", wall_enabled: false }];
const totals = (spend, leads) => ({ schema: "oiksys-ads.totals.v1", groups: [{ currency: "EUR", definition_id: "d1", data_origin: "real", current: { spend, leads }, previous: { spend: spend / 2, leads: leads / 2 }, change: { leads_percent: 100 } }] });
const TOTALS = { a: totals(100, 10), b: totals(50, 5), c: totals(30, 2) };
const batch = (...clients) => ({ schema: "oiksys-ads.clients-totals.v1", clients });
const entry = (id) => ({ client_id: id, totals: TOTALS[id] });

test("the batch as loose answers: an error is a failed client, an omitted one is not there, and what is not the contract fails", () => {
  const [A, B, C] = CLIENTS;
  const answer = batchAnswers([A, B, C], batch(entry("a"), { client_id: "b", error: { code: "unavailable" } }, { client_id: "x", totals: TOTALS.a }));
  assert.deepEqual(answer.open, [A, B]);
  assert.deepEqual(answer.settled.map((s) => [s.status, s.value ?? s.reason.status]), [["fulfilled", TOTALS.a], ["rejected", 503]]);
  assert.equal(batchAnswers([A], batch({ client_id: "a", error: { code: "not_found" } })).settled[0].reason.status, 404);
  // The same block as the loose reads over the same answers.
  assert.deepEqual(adsBlock(answer.open, answer.settled), adsBlock([A, B], [{ status: "fulfilled", value: TOTALS.a }, { status: "rejected", reason: { status: 503 } }]));
  // Every client omitted is what a 403 per client says; an answer of another shape is a failure, never «no clients».
  assert.throws(() => batchAnswers([A, B], batch()), { status: 403 });
  for (const body of [null, {}, { clients: [] }, { schema: "oiksys-ads.clients-totals.v1" }, { schema: "oiksys-ads.totals.v1", clients: [] }]) assert.throws(() => batchAnswers([A], body), { status: 502 });
  assert.deepEqual([404, 405, 400, 401, 403, 500, 503, undefined].map((status) => batchMissing({ status })), [true, true, false, false, false, false, false, false]);
});
