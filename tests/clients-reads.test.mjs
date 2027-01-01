// What the page of a client asks for: nothing about a client that an application does not have.
import assert from "node:assert/strict";
import test from "node:test";
import { clientReads } from "../public/_frame/v1/clients-reads.js";

const ADS = "/api/anuncios/v1", period = { query: "period=last_30_days" };
const refused = (status) => Object.assign(new Error("refused"), { status });
function reads(answer) {
  const asked = [];
  const own = clientReads({ read: async (url) => {
    asked.push(url);
    if (url === "/api/bff/v1/my-clients") return { clients: [] };
    return answer(url);
  } });
  return { asked, clients: () => own.clients().catch(() => null), figures: own.figures, ads: (id) => own.block("ads").read({ id }, period), attention: (id) => own.block("attention").read({ id }, period) };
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

test("the block of an application is asked for by client, and is shown only when it is of that client", async () => {
  const schema_version = "oiksys-work.v1", asked = [], answers = [{ client_id: "a&b", items: [{ label: "Próxima", text: "Lunes" }] }, { client_id: "a&b", items: [] }, { client_id: "other", items: [] }, { client_id: "a&b", items: [{ label: "Próxima", text: 7 }] }, { client_id: "a&b" }];
  const reads = clientReads({ blocks: [{ id: "app:visits", endpoint: "/api/visits/v1/client" }, { id: "app:none" }], read: async (url) => { asked.push(url); return { schema_version, ...answers.shift() }; } }), { read } = reads.block("app:visits"), client = { id: "a&b" };
  assert.deepEqual([await read(client), await read(client)], [{ kind: "ready", items: [{ label: "Próxima", text: "Lunes" }] }, { kind: "omit" }]);
  for (let n = 0; n < 3; n++) await assert.rejects(read(client), { status: 502 });
  assert.equal(asked[0], "/api/visits/v1/client?client=a%26b");
  assert.equal(reads.block("app:none"), null);
});

test("the way to Tareas follows the current client scope even with no tasks, and an unread scope stays unknown", async () => {
  const task = { id: "plane-tasks", per_client: true, actions: { leer: { all: false, clients: ["cl_a"] } } };
  const body = { schema_version: "oiksys.bff-my-permissions.v1", apps: [task] };
  const block = clientReads({ read: async url => { assert.equal(url, "/api/bff/v1/my-permissions"); return body; } }).block("app:plane-tasks");
  assert.equal(block.current, true);
  assert.equal((await block.read({ id: "cl_a" })).refused, false);
  assert.equal((await block.read({ id: "cl_b" })).refused, true);
  task.actions.leer = { all: true, clients: ["cl_a", "cl_b"] };
  assert.equal((await block.read({ id: "cl_b" })).refused, false);
  delete task.actions.leer;
  await assert.rejects(block.read({ id: "cl_b" }), { status: 502 });
  body.apps = [];
  assert.equal((await block.read({ id: "cl_a" })).refused, true);
});

test("One call for all the contacts, independent of how many clients there are, or a failure, never an empty answer by default", async () => {
  for (const n of [4, 31, 200]) {
    const contacts = Array.from({ length: n }, (_, i) => ({ client_id: "cl_" + i, name: "Rosa", role: null, phone: "600 000 000", email: null }));
    const asked = [], own = clientReads({ read: async url => { asked.push(url); return { schema_version: "oiksys.my-contacts.v1", contacts, may_write: ["cl_0"] }; } });
    const { of, writes } = await own.contacts();
    assert.equal(of.size, n);
    assert.deepEqual([...writes], ["cl_0"]);
    assert.deepEqual(asked, ["/api/bff/v1/my-contacts"]);
  }
  for (const body of [null, {}, { contacts: [] }, { schema_version: "oiksys.my-contacts.v1", contacts: [{}], may_write: [] }])
    await assert.rejects(clientReads({ read: async () => body }).contacts(), { status: 502 });
});

test("The calendar supplements today with the first future visit per client, only for a reader of Citas", async () => {
  const block = { id: "app:appointments", href: "/citas/", label: "Citas", endpoint: "/api/citas/v1/cliente" };
  const work = { sources: { [block.id]: () => [] } }, asked = [];
  const visit = (client, id, date, time) => ({ client, id, date, time, reason: "Hablar del pedido" });
  const read = async (url) => {
    asked.push(url);
    return { today: "2026-03-04", items: [
      visit("cl_a", "1", "2026-03-04", "12:30"), visit("cl_b", "2", "2026-03-08", "11:30"),
      visit("cl_b", "3", "2026-03-06", "10:00"), visit("cl_a", "4", "2026-03-05", "10:15"),
    ] };
  };
  assert.equal(clientReads({ read, blocks: [block] }).coming, null);
  assert.equal(clientReads({ read, work }).coming, null);
  const of = await clientReads({ read, work, blocks: [block] }).coming();
  assert.deepEqual(asked, ["/api/citas/v1/lista?dias=31"]);
  assert.deepEqual([of.size, of.get("cl_b").due, of.get("cl_a").row.shows.hour, of.get("cl_b").row.href], [2, "2026-03-06", "10:15", "/citas/?item=3"]);
  await assert.rejects(clientReads({ read: async () => ({}), work, blocks: [block] }).coming(), { status: 502 });
});
