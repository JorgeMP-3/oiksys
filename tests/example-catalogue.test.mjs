// A tool trusts the catalogue: it was tried against the simulator of the kit, which follows it. The example portal is
// where a colleague opens it first, so each of its answers has the shape, the contract and the periods that the catalogue
// says. A read that the catalogue gains and the example does not answer fails here.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { loadCatalogue } from "../devkit/catalogue/catalogue.mjs";
import { validate } from "../devkit/tests/schema.mjs";

const { document, capabilities } = loadCatalogue(), reads = capabilities.filter((cap) => cap.tipo !== "accion");
const operation = (cap) => document.paths[cap.ruta].get;
const PERIODS = document.components.parameters.anuncios_anuncios_v1_json_Periodo.schema.enum;
const named = (cap, name) => (operation(cap).parameters ?? []).some((one) => (one.$ref ? one.$ref.split("/").slice(1).reduce((o, k) => o[k], document) : one).name === name);
const cookies = {};
let demo;
// `who` is somebody of /__entrar, or a role of the example.
const enter = { ana: "/__entrar?quien=ana", dueno: "/__entrar?quien=dueno", studio: "/next/?rol=studio" };
const read = async (path, who = "ana") => {
  cookies[who] ??= (await fetch(demo.address + enter[who], { redirect: "manual" })).headers.getSetCookie()[0].split(";")[0];
  const answer = await fetch(demo.address + path, { headers: { cookie: cookies[who], accept: "application/json" } });
  return { status: answer.status, cache: answer.headers.get("cache-control"), body: await answer.json().catch(() => null) };
};
const clientsOf = async (who) => (await read("/api/bff/v1/clientes", who)).body.clients.map(({ id }) => id);
const totals = async (client, query, who) => (await read(`/api/anuncios/v1/clients/${client}/totals?${query}`, who)).body;
function follows(cap, { status, cache, body }, said) {
  assert.equal(status, 200, `${said}: ${JSON.stringify(body)}`);
  assert.equal(body.schema ?? body.schema_version, cap.contrato, `${said}: contract`);
  assert.equal(cache, "private, no-store", said);
  assert.deepEqual(validate(body, operation(cap).responses["200"].content["application/json"].schema, document), [], `${said}: shape`);
}

before(async () => { demo = await startExample({ port: 0, signIn: true }); });
after(() => demo?.close());

for (const cap of reads) test(`${cap.id}: the example portal answers what the catalogue says`, async () => {
  const clients = cap.ruta.includes("{client_id}") ? await clientsOf("ana") : [null];
  assert.ok(clients.length);
  for (const client of clients) {
    let path = cap.ruta.replace("{client_id}", client);
    if (path.includes("{work_item_id}")) path = path.replace("{work_item_id}", (await read(path.replace("/{work_item_id}", ""))).body.results[0].id);
    follows(cap, await read(path), path);
    if (!named(cap, "period")) continue;
    await Promise.all(PERIODS.map(async (period) => {
      const asked = `${path}?period=${period}${period === "custom" ? "&from=2026-11-02&to=2026-11-15" : ""}`;
      follows(cap, await read(asked), asked);
    }));
    assert.equal((await read(path + "?period=ever")).status, 400);
  }
});

test("each period has its own days and figures, and the ones before them", async () => {
  const [client] = await clientsOf("ana"), days = ({ from, to }) => (Date.parse(to) - Date.parse(from)) / 86400_000 + 1;
  const asked = await Promise.all(["yesterday", "last_7_days", "last_30_days"].map((period) => totals(client, "period=" + period)));
  assert.deepEqual(asked.map(({ periods: [period] }) => days(period)), [1, 7, 30]);
  assert.deepEqual(asked.map(({ groups: [group] }) => group.coverage.requested_days), [1, 7, 30]);
  const spend = asked.map(({ groups: [group] }) => Number(group.current.spend));
  assert.ok(spend[0] < spend[1] && spend[1] < spend[2], spend.join(" "));
  for (const { client_id, periods: [period] } of asked) {
    assert.equal(client_id, client);
    assert.equal(days({ from: period.comparison_from, to: period.comparison_to }), days(period));
    assert.equal(Date.parse(period.from) - Date.parse(period.comparison_to), 86400_000);
  }
});

test("with an account in another currency, or without adverts, the shape is the same", async () => {
  const cap = reads.find(({ id }) => id === "anuncios.totales"), [client] = await clientsOf("ana"), path = cap.ruta.replace("{client_id}", client);
  try {
    for (const [mode, groups] of [["moneda", 2], ["vacio", 0]]) {
      await read("/next/?anuncios=" + mode);
      const answer = await read(path);
      follows(cap, answer, mode);
      assert.equal(answer.body.groups.length, groups, mode);
    }
  } finally { await read("/next/?anuncios=ok"); }
});

test("the pieces of whoever asks, and of nobody else", async () => {
  const cap = reads.find(({ id }) => id === "bff.my-pieces"), [studio, ana] = await Promise.all(["studio", "ana"].map((who) => read(cap.ruta, who)));
  follows(cap, studio, "studio");
  assert.ok(studio.body.pending.length && studio.body.to_review.length, "who designs has pieces to finish and to be reviewed");
  assert.deepEqual([ana.body.vinculado, ana.body.pending, ana.body.to_review], [true, [], []]);
});

test("a client that is not of who asks is not there, in any read by client", async () => {
  const mine = await clientsOf("ana"), other = (await clientsOf("dueno")).find((id) => !mine.includes(id));
  assert.ok(other);
  for (const { ruta } of reads.filter((cap) => cap.ruta.includes("{client_id}")))
    assert.equal((await read(ruta.replace("{client_id}", other).replace("{work_item_id}", "p3"))).status, 404, ruta);
});
