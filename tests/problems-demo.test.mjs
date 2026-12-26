// The problems people tell, as the examples answer them (deploy/problems-demo.mjs): the cases of the contract, over HTTP.
import { test } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { answerProblems, problemsDesk } from "../deploy/problems-demo.mjs";
import { API } from "../public/_frame/v1/problems-model.js";
import { runCases } from "../test-support/problems-cases.mjs";

async function start(t) {
  const people = Object.fromEntries([["olga", true], ["luis", true], ["noa", false], ["nuria", false], ["clara", false, true], ["bruno", false, null]].map(([who, admin, guest = false]) => [who, { id: randomUUID(), name: who[0].toUpperCase() + who.slice(1) + " Ejemplo", admin, guest, active: true }]));
  let clock = Date.parse("2026-12-24T09:00:00Z");
  const desk = problemsDesk({ person: (id) => Object.values(people).find((one) => one.id === id) ?? null, now: () => clock });
  const server = createServer((req, res) => {
    const own = people[req.headers.authorization], url = new URL(req.url, "http://localhost");
    const session = own?.active ? { csrf_token: "token", user: { id: own.id, display_name: own.name, is_guest: own.guest, can_manage_roles: own.admin } } : null;
    answerProblems(desk, req, res, { url, session, origin }).catch((error) => { console.error(error); res.destroy(); });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); return new Promise((done) => server.close(done)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function ask(who, method, path, body, headers = {}) {
    const answer = await fetch(origin + API + path, { method, headers: { authorization: who, ...(body !== undefined && { origin, "content-type": "application/json", "x-csrf-token": "token" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const bytes = Buffer.from(await answer.arrayBuffer());
    return { status: answer.status, headers: answer.headers, bytes, body: /json/.test(answer.headers.get("content-type") ?? "") ? JSON.parse(bytes) : null };
  }
  return { ids: Object.fromEntries(Object.entries(people).map(([who, { id }]) => [who, id])),
    as: async (who) => ({ get: (path) => ask(who, "GET", path), post: (path, body, headers) => ask(who, "POST", path, body, headers) }),
    pass: async (ms) => { clock += ms; }, admin: async (who, is) => { people[who].admin = is; }, account: async (who, open) => { people[who].active = open; }, rename: async (who, name) => { people[who].name = name; },
    restart: null, audit: async () => desk.deleted().map(({ by, of }) => ({ action: "problem_deleted", by, of })) };
}
runCases(test, start);
