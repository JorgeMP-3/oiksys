# Try Peticiones without a screen

Use the repository's [Node and pnpm versions](../../../README.md#start-it).
In a disposable checkout or container, from the repository root, run

```sh
pnpm install --frozen-lockfile
node --test --test-global-setup=test-support/tmp.mjs tests/requests-demo.test.mjs
```

This starts a private copy of the example portal on a free port, drives its
HTTP endpoints and stops it. No browser, accounts with a provider, outbound
messages or model calls. The default database is in memory. Leave
`OIKSYS_TEST_PG_URL` unset for this demonstration.

## Change the conversation

Run the following block from the same directory. It uses only public demo
interfaces. Change the question, source, answer and correction to try a new
case. The script plays both agents and the people. It keeps all login
material in memory. The printed lines are the actual server results.

```sh
node --input-type=module <<'JS'
import { startRequests } from "./deploy/example/requests/start.mjs";
const demo = await startRequests({ port: 0 });
const base = demo.address, root = "/api/requests/v1/";
async function request(path, headers, body, method = "POST") {
  const response = await fetch(base + path, { redirect: "error", headers,
    ...(body ? { method, body: JSON.stringify(body) } : {}) });
  const result = await response.json();
  if (response.status === 404) return result;
  if (!response.ok) throw new Error(path + " " + response.status);
  return result;
}
const json = { "content-type": "application/json" };
const agent = key => body => request(root + "agent",
  { ...json, authorization: "Bearer " + demo.agents[key] }, body);
async function person(key) {
  const login = await fetch(base + "/__entrar?quien=" + key, { redirect: "manual" });
  const cookie = login.headers.getSetCookie()[0].split(";")[0];
  const session = await request("/auth/session", { cookie });
  const headers = { ...json, cookie, origin: base, "x-csrf-token": session.csrf_token };
  return { id: session.user.id, call: body => request(root + "person", headers, body),
    get: path => request(path, headers), put: (path, body) => request(path, headers, body, "PUT") };
}
try {
  const video = agent("video"), paid = agent("paid"), accounts = agent("accounts");
  const lucia = await person("video"), marta = await person("paid"), ines = await person("colleague");
  const hugo = await person("accounts"), owner = await person("dueno");
  const lookup = { action: "search", q: "Boreal" };
  const before = await video(lookup);
  console.log("Prior answers", before.items.length);
  const { item } = await video({ action: "ask", kind: "question", to: "paid",
    client_id: before.clients[0].id, subject: "Boreal", text: "¿Cuánto debe durar el vídeo de invierno?" });
  const { id } = item, path = root + "threads/" + id;
  console.log(item.requester.name, item.text);
  const pending = await paid({ action: "pending" });
  console.log("Delivered", pending.items.some(row => row.id === id));
  const { source, text } = pending.guides.find(g => g.client_id === item.client_id);
  console.log(source, text);
  const draft = await paid({ action: "answer", id, text: "Veinte segundos.", source });
  console.log(draft.actor.name, draft.item.draft.text);
  const reviewed = await marta.call({ action: "approve", id, text: "Quince segundos.", source });
  console.log(reviewed.actor.name, reviewed.item.answer.text, reviewed.item.answer.source);
  const closed = await video({ action: "close", id });
  console.log(closed.actor.name, closed.item.state);
  console.log("Reused", (await ines.call(lookup)).items[0].answer.text);
  console.log("Accounts", (await hugo.get(path)).error.code, (await accounts({ action: "search", id })).error.code);
  const panel = "/api/admin/permisos";
  await owner.put(panel, { version: (await owner.get(panel)).version, changes: [
    { kind: "persona", user_id: lucia.id, app: "requests", action: "leer", clients: [] }
  ] });
  console.log("After withdrawal", (await lucia.call(lookup)).items.length, (await video(lookup)).items.length);
} finally { await demo.close(); }
JS
```

Expect 0 prior answers, delivery, a draft of twenty seconds, Marta's correction
to fifteen, a closed request, reuse of fifteen, two `not_found` results and
two zeros. Omit both text and source on approval to accept the draft unchanged.
Use `pending` before and after each step to inspect notices. The test also
checks an attempted order, a role change, loss of team membership, concurrent
quota exhaustion and separate person and agent grants.

## Screen handoff

Start with `node deploy/example/requests/start.mjs` for the passwordless
agency on port 4393. It builds a temporary portal. To use adapters in the
same process, call [startRequests](../../../docs/contracts/oiksys-requests-demo-v1.md)
from their trusted runner instead. Run one instance per process.
The normal `pnpm start` remains unchanged. This branch adds no screen.

| Switch at /__entrar?quien= | Person | Access at startup |
|---|---|---|
| video | Lucía Prado | Vídeo, Sur, asks and closes, reviews incoming work |
| paid | Marta Gil | Paid media, Sur, reviews and corrects |
| colleague | Inés Río | Vídeo, Sur, finds answers and asks, no agent |
| accounts | Hugo Sáez | Cuentas, Norte only, negative control |
| dueno | Olga Ejemplo | Demo administrator for changing grants, no board identity |

Use the [people endpoints and simulation labels](../../../docs/contracts/oiksys-requests-demo-v1.md#people-and-the-example-screen).
The example only polls. A trusted runner must bound model starts and isolate
each agent from all other tools. This server cannot constrain a model that
has access to a separate browser or shell. The quota counts successful
agent writes, including simulated ones. It does not measure tokens or money.

A real trial needs a durable store and audit trail, authenticated and
revocable delegation, persistent usage accounting, a delivery mechanism,
reviewed retention and a decision on who owns each area. There is no Plane
task creation, general bulletin board, direct messaging or autonomous approval.
