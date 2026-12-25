// The acted agents in the other company, asked with the words that the page itself sends: they have to find what is new,
// and not give back the answer they are asked about.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import T from "../deploy/example/requests/public/texts.js";
import { startRequests } from "../deploy/example/requests/start.mjs";
import { connect } from "../test-support/requests-change.mjs";

const { areas, change } = JSON.parse(await readFile(new URL("../deploy/workshop/requests.json", import.meta.url)));

test("the acted agent of the workshop finds the new drawing, or leaves it to its person", async t => {
  const demo = await startRequests({ port: 0, company: "workshop", desk: o => actedDesk({ ...o, pace: 5 }) });
  t.after(demo.close);
  const { login, send } = connect(demo), asks = await login(areas[change.from].lead), decides = await login(areas[change.to].lead);
  const saved = (await asks.get(change.id)).item;
  const ask = previous_id => ({ action: "ask", client_id: saved.client_id, to: change.to, kind: "question", subject: saved.subject, text: T.still.text, previous_id });
  const seen = async (id, state) => { for (let i = 0; i < 200; i++) { const { item } = await decides.get(id); if (item.state === state) return item; await wait(15); } assert.fail("it did not get to " + state); };

  const { item } = await asks.call(ask(change.id));
  const { draft } = await seen(item.id, "waiting");
  assert.deepEqual([draft.text, draft.source], [change.current, change.source]);

  // Asked again once it is saved, the only thing written is still that drawing, not the saved answer as if it were news.
  await decides.call({ action: "approve", id: item.id, draft_id: draft.id, replaces: change.id });
  const again = (await asks.call(ask(item.id))).item;
  assert.equal((await seen(again.id, "waiting")).draft.source, change.source);

  // Of an answer without a newer sheet nothing is invented: it waits for whoever is responsible.
  const other = (await asks.board()).items.find(one => one.answer && one.to === change.to && one.id !== item.id && one.id !== change.id);
  if (other) {
    const { item: open } = await asks.call({ ...ask(other.id), client_id: other.client_id, subject: other.subject });
    await wait(400);
    const now = (await decides.get(open.id)).item;
    assert.notEqual(now.draft?.text, other.answer.text);
  }
  assert.equal((await send("/api/requests/v1/my-agent", asks.headers)).acted, true);

  // Whoever has another client does not see this one anywhere in the portal, not even its name.
  const apart = await login("delivery");
  for (const path of ["/api/requests/v1/board", "/api/requests/v1/home", "/api/bff/v1/clientes", "/api/bff/v1/my-clients", "/api/bff/v1/buscar?q=balda", "/next/", "/next/clientes/"]) {
    const answer = await fetch(demo.address + path, { headers: { cookie: apart.headers.cookie } }), text = await answer.text();
    assert.equal(answer.status, 200, path);
    assert.ok(!text.includes(saved.client_id) && !/Papel de Río|balda/i.test(text), path);
  }
  await apart.get(change.id, 404);
});
