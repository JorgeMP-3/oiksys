import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { connector } from "../test-support/connected-agents.mjs";
import { ok, permission, refused, walk } from "../test-support/walk-operations.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs");
const { MATRIX } = await import("../src/installation-roles.mjs");

test("Every operation · client facts and questions between two areas", async t => {
  const [ownerId, reader, writer, peer, visitor] = Array.from({ length: 5 }, () => randomUUID());
  const names = { [ownerId]: "Luis Pardo", [reader]: "Lucía Ramos", [writer]: "Marta Gil", [peer]: "Nora Vega", [visitor]: "Hugo Prado" };
  const roles = { [reader]: "studio", [writer]: "accounts", [peer]: "accounts" }, wire = connector();
  const areas = ["studio", "accounts"].map(id => ({ ...MATRIX.roles.find(role => role.id === "carpentry"), id, label: id }));
  const f = await company(t, { wire, names, roles, guests: [visitor], matrix: { ...MATRIX, roles: [...MATRIX.roles, ...areas] } });
  const owner = (path, method = "GET", data) => f.as(ownerId, method, path, data);
  const a = await f.client("Obrador Lumbre"), b = await f.client("Cocinas Brizal");
  const connect = async who => {
    const one = await wire.connect(f.db, who);
    Object.assign(one.areas, { context: "write", mcp: "write" });
    return one;
  };
  for (const id of [reader, writer, peer]) {
    await f.give(id, id === writer ? [a] : [a, b], "clientes.leer", "context.leer", "context.editar", ...(id === writer ? [] : ["context.confirmar"]));
    await permission(owner, id, "mcp:editar", "*");
  }
  const [agent, other, guest] = await Promise.all([writer, reader, visitor].map(connect));
  const call = (one, path, args) => f.agent(one.person_id, undefined, { path: "/internal/" + path, connection: one.id, ...args });
  const facts = (one, client_id = a) => call(one, "context/v1/read", { client_id });
  const propose = (one, client_id = a) => call(one, "proposed-texts/v1/propose", { client_id, facts: [
    { title: "Contacto", text: "Llamar antes de entregar.", said_by: null, said_on: null, over: null },
  ] });
  const request = (one, action, args) => call(one, "requests/v1/" + action, args);
  const read = (one, id) => request(one, "read", { id });
  const ask = (one, client_id = a, question = "¿A quién llamamos?") => request(one, "ask",
    { client_id, area: one === other ? "accounts" : "studio", question, about: null, another: true });
  const send = async (client_id, question) => {
    const { id } = ok(await ask(other, client_id, question)).request;
    ok(await f.as(reader, "PUT", "/api/bff/v1/requests/" + id, { client_id, area: "accounts", question, about: null }));
    return id;
  };
  const waiting = await send(a, "¿Cuándo se paga?"), hidden = await send(b, "¿Cuándo se entrega?");
  const unsent = ok(await ask(other, a, "¿A qué precio?")).request.id;
  const message = (one, id) => request(one, "message", { id, message_id: null, text: "¿De qué mes?" });
  const draft = (one, id) => request(one, "draft", { id, draft_id: null, title: "Pago", text: "El día cinco." });
  const closed = async id => refused(await read(agent, id));
  const note = { title: "Plazos", text: "Entrega en dos días." };
  ok(await f.write(reader, a, randomUUID(), 0, note));
  ok(await f.write(reader, b, randomUUID(), 0, { title: "Color", text: "Usar el azul." }));
  assert.equal((await f.page(writer, b)).status, 404);
  const shared = body => {
    assert.equal(body.client.id, a);
    assert.deepEqual(body.texts.map(one => one.text), [note.text]);
  };
  const proposalsOfReader = async () => assert.deepEqual(ok(await f.as(reader, "GET", "/api/bff/v1/clients/" + a + "/proposed-texts")).waiting, []);
  await walk(t, "requests", { db: f.db, agent, wire, owner, guest }, {
    get_client_context: { ask: facts, restore: [a], hidden: async () => refused(await facts(agent, b)),
      colleague: async () => shared(ok(await facts(other))), allowed: shared },
    propose_client_facts: { ask: propose, restore: [a], hidden: async () => refused(await propose(agent, b)),
      colleague: proposalsOfReader, allowed: async body => {
        assert.equal(body.proposed[0].state, "proposed");
        await proposalsOfReader();
      } },
    ask_area: { ask, restore: [a], hidden: async () => refused(await ask(agent, b)), colleague: () => closed(unsent),
      allowed: async body => {
        assert.equal(body.request.state, "prepared");
        refused(await read(other, body.request.id));
      } },
    my_requests: { ask: who => read(who, waiting), restore: [a], hidden: () => closed(hidden), colleague: () => closed(unsent),
      allowed: body => assert.equal(body.request.question, "¿Cuándo se paga?") },
    prepare_message: { ask: who => message(who, waiting), restore: [a],
      hidden: async () => refused(await message(agent, hidden)), colleague: async () => refused(await message(agent, unsent)),
      allowed: body => assert.equal(body.request.prepared_message.text, "¿De qué mes?") },
    draft_answer: { ask: who => draft(who, waiting), restore: [a],
      hidden: async () => refused(await draft(agent, hidden)), colleague: async () => refused(await draft(agent, unsent)),
      allowed: async body => {
        assert.equal(body.request.draft.text, "El día cinco.");
        assert.equal(ok(await read(other, waiting)).request.draft, null);
      } },
  });

  await t.test("ask_area · a question about the office waits for its person", async () => {
    // The portal stores the office as an internal workspace with its own client ID.
    const office = await f.client("La oficina"), question = "¿Dónde pedimos vacaciones?";
    refused(await ask(agent, office, question));
    refused(await ask(guest, office, question));
    for (const id of [reader, writer, peer])
      await f.give(id, [a, office], "clientes.leer", "context.leer", "context.editar", ...(id === writer ? [] : ["context.confirmar"]));
    const prepared = ok(await ask(agent, office, question)).request;
    assert.equal(prepared.state, "prepared");
    assert.equal(prepared.client.id, office);
    refused(await read(other, prepared.id));
    const sent = ok(await f.as(writer, "PUT", "/api/bff/v1/requests/" + prepared.id,
      { client_id: office, area: "studio", question, about: null })).request;
    assert.equal(sent.state, "waiting");
    const received = ok(await read(other, prepared.id)).request;
    assert.equal(received.question, question);
    assert.equal(received.client.id, office);
    assert.doesNotMatch(JSON.stringify(received), /Obrador Lumbre|Cocinas Brizal/);
    await permission(owner, reader, "clientes:leer", [a]);
    refused(await read(other, prepared.id));
  });
});
