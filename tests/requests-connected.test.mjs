// With the real desk connected to the portal, and no program behind it: what the page offers follows the permissions of now,
// and nobody plays an agent, because that would spend the write a turn has kept for its answer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openBudget } from "../deploy/example/requests-agents/budget.mjs";
import { openDesk } from "../deploy/example/requests-agents/desk.mjs";
import { openDoor } from "../deploy/example/requests-agents/door.mjs";
import { startPortal } from "../deploy/example/requests-agents/portal.mjs";
import { ANSWERS, AREAS, ASKS, CHANGE, ERRANDS } from "../deploy/example/requests-agents/texts.mjs";

test("the desk of the real agents, in the portal", async (t) => {
  const demo = await startPortal({ desk: openDesk({ budget: openBudget() }) });
  t.after(() => demo.close());
  const lead = (area) => AREAS[area].lead, mine = async (who) => (await demo.request(who, "my-agent")).data;
  const { client_id } = (await demo.request(lead(ASKS), "threads/" + CHANGE.id)).data.item;

  await t.test("nobody plays an agent, and nothing of its day is spent", async () => {
    const left = async () => (await demo.request(lead(ANSWERS), "board")).data.quota;
    const before = await left(), command = { action: "ask", to: ASKS, client_id, kind: "question", subject: "Una duda", text: "De ejemplo." };
    for (const area of [ANSWERS, ASKS]) assert.equal((await demo.request(lead(area), "simulate", { ...command, to: area === ASKS ? ANSWERS : ASKS })).status, 403);
    assert.deepEqual(await left(), before);
    assert.equal((await demo.request(lead(ANSWERS), "person", command)).status, 200, "the person goes on as always");
  });

  await t.test("what came with the example is marked for the screen, and an agent does not read it", async () => {
    const door = await openDoor({ server: demo.address });
    t.after(() => door.close());
    const marked = (await demo.threads()).filter((one) => one.draft_by?.sample || one.requester.sample);
    assert.ok(marked.length > 1);
    const answer = await fetch(`${door.address}/mcp`, { method: "POST", headers: { authorization: `Bearer ${demo.agents[ANSWERS]}`, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search", arguments: {} } }) });
    const [{ text }] = (await answer.json()).result.content;
    for (const { id } of marked.filter((one) => one.answer)) assert.ok(text.includes(id), id);
    assert.doesNotMatch(text, /"sample"/);
  });

  await t.test("the errand that names a client is offered only while its person may ask about it", async () => {
    assert.equal((await mine(lead(ASKS))).example, ERRANDS.change);
    for (const who of [...Object.keys(AREAS).filter((area) => area !== ASKS).map(lead), CHANGE.previousRequester]) assert.equal((await mine(who)).example, null, who);
    // Administración takes the client away, and the page stops offering it without starting anything again.
    const login = await fetch(demo.address + "/__entrar?quien=dueno", { redirect: "manual" }), cookie = login.headers.getSetCookie()[0].split(";")[0];
    const session = async (as) => { const answer = await fetch(demo.address + "/auth/session", { headers: { cookie: as } }); return answer.json(); };
    const headers = { cookie, origin: demo.address, "content-type": "application/json", "x-csrf-token": (await session(cookie)).csrf_token };
    const asker = await fetch(demo.address + "/__entrar?quien=" + lead(ASKS), { redirect: "manual" }), { user } = await session(asker.headers.getSetCookie()[0].split(";")[0]);
    const change = async (action, clients) => {
      const { version } = await (await fetch(demo.address + "/api/admin/permisos", { headers })).json();
      const answer = await fetch(demo.address + "/api/admin/permisos", { method: "PUT", headers, body: JSON.stringify({ version, changes: [{ kind: "persona", user_id: user.id, app: "requests", action, clients }] }) });
      assert.equal(answer.status, 200);
    };
    for (const action of ["ask", "leer"]) {
      await change(action, []);
      assert.equal((await mine(lead(ASKS))).example, null, action);
      await change(action, [client_id]);
      assert.equal((await mine(lead(ASKS))).example, ERRANDS.change, action);
    }
  });
});
