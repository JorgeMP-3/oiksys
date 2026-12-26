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
  return { asked, clients: () => own.clients().catch(() => null), figures: own.figures, ads: (id) => own.block("ads").read({ id }, period), attention: (id) => own.block("attention").read({ id }, period), reception: (id) => own.block("reception").read({ id }) };
}

test("what the list has said that Anuncios does not have is not asked for, and an open client asks only for its own", async () => {
  const { asked, clients, figures, ads, attention } = reads((url) => { if (url === `${ADS}/clients`) return { clients: [{ id: "cl_a", wall_enabled: true }, { id: "7", oiksys_id: "cl_b", wall_enabled: false }] }; throw refused(503); });
  await clients();
  await assert.rejects(ads("cl_none"), { status: 503 });
  assert.ok(!asked.includes(`${ADS}/clients`), "opened by its address, the list is not read for it");
  await figures([{ id: "cl_a" }]).catch(() => null);
  const before = asked.length;
  await assert.rejects(ads("cl_none"), { status: 404 });
  await assert.rejects(attention("cl_none"), { status: 404 });
  assert.equal(asked.length, before);
  for (const id of ["cl_a", "cl_b"]) await assert.rejects(ads(id), { status: 503 }, "the ones it has are asked for, with either of their names");
  await clients();
  await assert.rejects(ads("cl_none"), { status: 503 }, "after reading the clients again, what was known of before does not count");
});

test("the conversations of a client say that there are more", async () => {
  const read = (next_cursor, items = [{ id: "r1", title: "Hola", client_name: "Uno" }]) => reads(() => ({ schema_version: "oiksys.reception.summary.v1", items, next_cursor })).reception("cl_a");
  assert.deepEqual([(await read(null)).more, (await read("c")).more, (await read(null, [])).kind, (await read("c", [])).kind], [false, true, "empty", "ready"]);
});

test("the list is read with what it adds up to, in one read or client by client", async () => {
  const group = (spend) => ({ currency: "EUR", definition_id: "d", data_origin: "real", current: { spend, leads: 1 }, previous: null }), spent = { cl_a: "10.00", cl_b: "5.00" };
  for (const together of [true, false]) {
    const { figures } = reads((url) => {
      if (url === `${ADS}/clients`) return { clients: [...Object.keys(spent), "cl_c"].map((id) => ({ id, wall_enabled: true })) };
      if (url.startsWith(`${ADS}/clients/totals`)) { if (!together) throw refused(404); return { schema: "oiksys-ads.clients-totals.v1", clients: Object.entries(spent).map(([id, spend]) => ({ client_id: id, totals: { groups: [group(spend)] } })) }; }
      const id = /cl_./.exec(url)[0]; if (!spent[id]) throw refused(403); return { groups: [group(spent[id])] };
    });
    const { of, totals } = await figures(["cl_a", "cl_b", "cl_c"].map((id) => ({ id })));
    assert.deepEqual([[...of.keys()], totals.rows.map((row) => [row.spend, row.clients]), totals.failed], [["cl_a", "cl_b"], [[15, 2]], 0], String(together));
  }
  assert.deepEqual(await reads(() => ({ clients: [] })).figures([{ id: "cl_a" }]), { of: new Map(), totals: null });
});

test("a piece of a client opens in Inicio only when Inicio has it, and where it lives when not", async () => {
  const PROJECT = "/api/sections/studio?project_id=p1", piece = (id) => ({ work_item: { name: id, href: "/demo/" + id }, approval: { execution_id: id } });
  const ask = async (pieces, before = async () => {}) => {
    const asked = [], own = clientReads({ link: (href) => href, work: { sources: pieces ? { pieces: async () => { asked.push("pieces"); return pieces(); } } : {} },
      read: async (url) => { asked.push(url); return url === PROJECT ? { schema_version: "nexo-estudio.v1", pending: [], to_review: [piece("e1"), piece("e2")], next_cursor: {} } : { schema_version: "oiksys.bff-my-clients.v1", clients: [] }; } });
    await before(own);
    asked.length = 0;
    return { keys: (await own.block("studio").read({ id: "cl_a", plane: "p1" })).review.items.map((one) => [one.key, one.href]), asked };
  };
  const home = async () => [{ key: "pieces:e1" }], one = [["pieces:e1", "/demo/e1"], [null, "/demo/e2"]], none = [[null, "/demo/e1"], [null, "/demo/e2"]];
  assert.deepEqual(await ask(home), { keys: one, asked: [PROJECT, "pieces"] }, "a client opened by its address");
  assert.deepEqual(await ask(home, (own) => own.work.pieces()), { keys: one, asked: [PROJECT] }, "the list has asked already");
  assert.deepEqual((await ask(home, async (own) => { await own.work.pieces(); await own.clients(); })).asked, [PROJECT, "pieces"], "and what it knew ends when it is read again");
  assert.deepEqual(await ask(async () => { throw refused(503); }), { keys: none, asked: [PROJECT, "pieces"] }, "the pieces of the client do not depend on it");
  assert.deepEqual(await ask(null), { keys: none, asked: [PROJECT] }, "who does not review");
});
