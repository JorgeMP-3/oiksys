// What the page of a client asks for: nothing about a client that an application does not have.
import assert from "node:assert/strict";
import test from "node:test";
import { clientReads } from "../public/_frame/v1/clients-reads.js";

const ADS = "/api/anuncios/v1", period = { query: "period=last_30_days" };
const refused = (status) => Object.assign(new Error("refused"), { status });
function reads(answer) {
  const asked = [];
  const own = clientReads({ blocks: [{ id: "ads" }, { id: "attention" }], read: async (url) => {
    asked.push(url);
    if (url === "/api/bff/v1/my-clients") return { clients: [] };
    return answer(url);
  } });
  return { asked, clients: () => own.clients().catch(() => null), figures: own.figures, ads: (id) => own.block("ads").read({ id }, period), attention: (id) => own.block("attention").read({ id }, period) };
}

test("the figures of a client that Anuncios does not have are not asked for, and its two blocks are left out", async () => {
  const { asked, clients, ads, attention } = reads((url) => { if (url === `${ADS}/clients`) return { clients: [{ id: "cl_a", wall_enabled: true }, { id: "7", oiksys_id: "cl_b", wall_enabled: false }] }; throw refused(503); });
  await clients();
  await assert.rejects(ads("cl_none"), { status: 404 });
  await assert.rejects(attention("cl_none"), { status: 404 });
  assert.deepEqual(asked, [`${ADS}/clients`, "/api/bff/v1/my-clients"], "who it has is asked for once, beside the clients");
  for (const id of ["cl_a", "cl_b"]) await assert.rejects(ads(id), { status: 503 }, "the ones it has are asked for, with either of their names");
  assert.equal(asked.length, 4);
});

test("when who Anuncios has cannot be read, each client is asked for and the next reading tries again", async () => {
  let down = true;
  const { asked, clients, ads, figures } = reads((url) => { if (url === `${ADS}/clients`) { if (down) throw refused(503); return { clients: [] }; } throw refused(503); });
  await clients();
  await assert.rejects(ads("cl_a"), { status: 503 });
  assert.ok(asked.some((url) => url.startsWith(`${ADS}/clients/cl_a/totals`)));
  await assert.rejects(figures([{ id: "cl_a" }]), { status: 503 });
  down = false;
  assert.equal((await figures([{ id: "cl_a" }])).size, 0);
});
