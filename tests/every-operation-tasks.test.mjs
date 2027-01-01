import assert from "node:assert/strict";
import { after, test } from "node:test";
import { agency, at, colleagues, COPY, FINISH, GIVE, grant, HAND, MOVE, people, PIECE, work } from "../test-support/agency.mjs";
import { bookshop, cafe, companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { rows } from "../test-support/operation-rows.mjs";
import { allow, ok, refused, walk } from "../test-support/walk-operations.mjs";

const start = await companyWithTasks({ after });
const mine = "plane-tasks.mine@1", team = "plane-tasks.team@1";
// The way out gives agents forty requests a minute. A fresh agency per group keeps this independent of machine speed.
for (const group of ["tasks", "task-updates", "task-creation"]) test("Every operation · " + group, async t => {
  const { company, member, owner, agent, wire, a, c, set, connect, lists } = await agency(t, start, { projects: work() });
  const { db, plane, readApp, listReads, prepare, withdraw } = company;
  const other = await connect(owner, people[0]);
  await allow(member.api, agent, team);
  await set([grant(member.id, [a, c], "leer", "clientes")]);
  const own = at(bookshop, 70), theirs = at(bookshop, 73), hidden = at(cafe, 80);
  const ownList = async () => assert.deepEqual(await lists(owner), []);
  const read = operation => {
    const ask = who => readApp(who, { operation });
    const ids = async () => ok(await ask(agent)).items.map(item => item.id);
    return { ask, hidden: async () => {
      assert.ok(plane.projects[cafe].tasks.some(task => task.id === hidden.split(".")[1]));
      assert.ok(!(await ids()).includes(hidden));
    }, colleague: async () => assert.equal((await ids()).includes(theirs), operation === team),
    allowed: body => assert.ok(body.items.some(task => task.id === own)) };
  };
  const propose = (id, input, outside, colleague) => {
    const ask = who => prepare(who, input, id);
    return { ask, hidden: async () => refused(await prepare(agent, outside, id)),
      colleague: colleague ? async () => refused(await prepare(agent, colleague, id)) : ownList,
      allowed: ownList };
  };
  const one = (item, more) => ({ tasks: [{ item, ...more }] });
  const task = (id, item, more) => propose(id, one(item, more), one(hidden, more), one(theirs, more));
  const give = client => ({ client, to: "Lucía", title: "Llamar a la fábrica" });
  const copy = client => ({ item: PIECE, copies: [{ client }] });
  const empty = answer => assert.deepEqual(ok(answer), { operations: [], changes: [] });
  const outside = () => plane.asked.filter(request => request.method !== "GET").length;
  const examples = {
    list_app_reads: { ask: listReads, lost: empty, guest: empty, cut: empty,
      prepareCut: async fresh => {
        await allow(member.api, fresh, mine, team);
        return () => listReads(fresh);
      },
      ungranted: async () => {
        const blank = ok(await listReads(await wire.connect(db, member.id)));
        assert.deepEqual([blank.operations, blank.changes], [[], []]);
        assert.ok(blank.not_allowed.some(line => line.id === mine));
      },
      colleague: async () => assert.deepEqual(ok(await listReads(other)).operations.map(row => row.id), [mine]),
      allowed: body => assert.deepEqual(body.operations.map(row => row.id).sort(), [mine, team]) },
    [mine]: read(mine), [team]: read(team),
    [FINISH]: task(FINISH, own),
    [HAND]: task(HAND, at(bookshop, 71), { to: "Lucía" }),
    [MOVE]: task(MOVE, at(bookshop, 54), { due: "2030-10-12" }),
    [COPY]: propose(COPY, copy(c), copy("Cubiertas Benimar")),
    [GIVE]: propose(GIVE, give(a), give("Cubiertas Benimar")),
  };
  const relevant = Object.fromEntries(Object.entries(examples).filter(([id]) => rows.get(id).group === group));
  await walk(t, group, { db, agent, api: member.api, owner: owner.api, wire, outside }, relevant);
  assert.equal(outside(), 0, "preparing work never writes in Plane");
  if (group === "tasks") {
    const prepareOne = async (who, title) => ok(await prepare(who, { client: a, title }, GIVE)).id;
    const id = await prepareOne(agent, "Revisar el pedido");
    // A failed refusal must not consume the proposal used for the other checks.
    const beforeLoss = await prepareOne(agent, "Revisar el albarán");
    const stillWaiting = async () => assert.ok((await lists()).some(p => p.id === id && p.state === "prepared"));
    const takeBack = who => withdraw(who, id);
    await walk(t, "withdraw", { db, agent, api: member.api, owner: owner.api, wire, outside }, {
      withdraw_change: {
        ask: takeBack,
        askLost: () => withdraw(agent, beforeLoss),
        lost: answer => {
          refused(answer);
          assert.equal(answer.status, 404);
          assert.equal(answer.body.error.code, "not_found");
        },
        ungranted: async () => {
          const previous = agent.areas.mcp;
          agent.areas.mcp = "read";
          try { refused(await takeBack(agent)); } finally { agent.areas.mcp = previous; }
        },
        colleague: async () => {
          for (const who of [other, await wire.connect(db, member.id, { areas: agent.areas })]) {
            refused(await takeBack(who));
            await stillWaiting();
          }
        },
        prepareCut: async fresh => {
          await allow(member.api, fresh, GIVE);
          const pending = await prepareOne(fresh, "Confirmar el envío");
          return () => withdraw(fresh, pending);
        },
        allowed: body => assert.equal(body.result, "withdrawn"),
      },
    });
  }
});

test("Every operation · a handover counts both eligible colleagues with the same name", async t => {
  const pair = colleagues("Nora Campos", "Nora Campos");
  const { company, member, agent, a, join, set, lists } = await agency(t, start, { projects: work(), people: [...people, ...pair.map(one => one.plane)] });
  await set([grant(member.id, [a], "leer", "context")]);
  for (const one of pair) await join(one, id => ["clientes", "context", "plane-tasks"].map(app => grant(id, [a], "leer", app)), bookshop);
  const hand = to => company.prepare(agent, { tasks: [{ item: at(bookshop, 70), to }] }, HAND);
  const answer = await hand("Nora Campos");
  assert.equal(answer.status, 404);
  assert.equal(answer.body.reason, "no_person");
  assert.deepEqual(answer.body.instead, [{ client: "Tejados Alameda", names: [], administer: [], more: 2, same_name: 2 }]);
  assert.deepEqual(await hand("Desconocida"), answer, "the alternatives never explain why the name was refused");
  // Only one can still receive it. A namesake outside the client is neither counted nor announced.
  await set([grant(pair[1].id, [], "leer", "clientes")]);
  assert.deepEqual((await hand("Nora")).body.instead, [{ client: "Tejados Alameda", names: [], administer: [], more: 1 }]);
  assert.deepEqual(await lists(), []);
  // Once the names shown in the portal are different, the exact choice can be prepared for approval.
  await set([grant(pair[1].id, [a], "leer", "clientes")]);
  await company.db.run("UPDATE identities SET name=$1 WHERE user_id=$2", ["Nora Campos Gil", pair[0].id]);
  assert.equal(ok(await hand("Nora Campos Gil")).result, "prepared");
  assert.equal((await lists())[0].parts[0].items[0].who[0].name, "Nora Campos Gil");
});

test("Every operation · Inicio names a task recipient only when the agent can read what is known of the client", async t => {
  const { company, member, owner, agent, a, b, set, connect, lists } = await agency(t, start, { projects: work() });
  await connect(owner, people[0]);
  await set([member, owner].map(one => grant(one.id, [a], "leer", "context")));
  await allow(member.api, agent, "oiksys-home.read@1");
  agent.areas.context = "none";
  const give = ok(await company.prepare(agent, { client: a, to: "Lucía", title: "Llamar a la fábrica" }, GIVE));
  const hand = ok(await company.prepare(agent, { tasks: [{ item: at(bookshop, 70), to: "Lucía" }] }, HAND));
  const read = async () => {
    const body = ok(await company.readHome(agent));
    assert.deepEqual(body.failed, []);
    return [give, hand].map(({ id }) => {
      const row = body.waits.find(one => one.change === id), change = body.prepared.find(one => one.change === id);
      assert.ok(row && change?.waiting, id);
      return [row, change];
    });
  };
  const without = await read();
  assert.match(without[0][0].title, /Llamar a la fábrica/);
  assert.doesNotMatch(JSON.stringify(without), /Lucía|Roble/);
  assert.match(JSON.stringify(await lists()), /Lucía Roble/, "the person still sees the recipient before approval");
  agent.areas.context = "read";
  for (const [row, change] of await read()) {
    assert.match(row.title, /Lucía Roble/);
    assert.match(change.what, /Lucía Roble/);
  }
  await set([grant(member.id, [b], "leer", "context")]);
  assert.doesNotMatch(JSON.stringify(await read()), /Lucía|Roble/);
});

test("Every operation · ending the connection during a refusal leaves no names", async t => {
  const { company, member, owner, agent, a, set, connect, wire, lists } = await agency(t, start, { projects: work() });
  await connect(owner, people[0]);
  await set([member, owner].map(one => grant(one.id, [a], "leer", "context")));
  const give = () => company.prepare(agent, { client: a, to: "Desconocida", title: "Preparar el pedido" }, GIVE);
  assert.match(JSON.stringify((await give()).body.instead), /Lucía Roble/);
  let disconnect = false;
  wire.gateway = async (...args) => {
    const response = await fetch(...args);
    assert.equal(response.status, 409);
    if (disconnect) Object.assign(agent, { ended_at: 1_800_000_501, ended_by: "person" });
    else agent.areas.context = "none";
    return response;
  };
  const hidden = { status: 404, body: { error: { code: "not_found" } } };
  assert.deepEqual(await give(), { status: 404, body: { ...hidden.body, reason: "no_person" } });
  agent.areas.context = "read";
  disconnect = true;
  assert.deepEqual(await give(), hidden);
  assert.ok(agent.ended_at);
  assert.deepEqual(await give(), hidden);
  assert.deepEqual(await lists(), []);
});
