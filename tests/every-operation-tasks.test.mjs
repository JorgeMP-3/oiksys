import assert from "node:assert/strict";
import { after, test } from "node:test";
import { agency, at, COPY, FINISH, GIVE, grant, HAND, MOVE, people, PIECE, work } from "../test-support/agency.mjs";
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
    list_app_reads: { ask: listReads, lost: empty, guest: empty,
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
  if (group === "tasks") await t.test("withdraw_change · only the connection that prepared it", async () => {
    const item = ok(await prepare(agent, { client: a, title: "Revisar el pedido" }, GIVE));
    for (const who of [other, await wire.connect(db, member.id, { areas: agent.areas })]) {
      refused(await withdraw(who, item.id));
      assert.ok((await lists()).some(p => p.id === item.id && p.state === "prepared"));
    }
    assert.equal(ok(await withdraw(agent, item.id)).result, "withdrawn");
  });
});
