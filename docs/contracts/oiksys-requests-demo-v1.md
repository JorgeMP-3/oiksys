# Peticiones · example only · v1

Run in a fresh Node process with the repository's frozen dependencies. Import this
entry point before any portal code (the installation is read once per process).

```js
import { startRequests } from "./deploy/example/requests/start.mjs";
const demo = await startRequests({ port: 0 }); // loopback, ephemeral port
try {
  const call = async (account, action, args = {}) => {
    const response = await fetch(demo.address + "/api/requests/v1/agent", {
      method: "POST", redirect: "error",
      headers: { authorization: "Bearer " + demo.agents[account], "content-type": "application/json" },
      body: JSON.stringify({ action, ...args })
    });
    return response.json();
  };
  const { item } = await call("video", "ask", {
    client_id: "cl_00000000000000000000000001", to: "paid", kind: "question",
    subject: "¿Cuánto debe durar el vídeo?", text: "Para la campaña de invierno."
  });
  const { items } = await call("paid", "pending");
  const task = items.find(row => row.id === item.id);
  await call("paid", "answer", { id: task.id, text: "Quince segundos.", source: "Ficha de invierno, sección 2" });
} finally { await demo.close(); }
```

The trusted runner owns the server and binds **one** account per adapter.
`demo.agents.video` and `demo.agents.paid` are separate opaque credentials,
generated at startup, valid only in that instance. `accounts` is a negative
control with only client 02 (same ID as above ending in 02, Norte). Video and
Paid share client 01 (Sur). Never print, store, send to a model or put a
credential in arguments. Expose only five fixed tools, no arbitrary HTTP,
account selection, browser, shell, files or other tools. This matters because
the example portal lets a browser switch people without a password.
No cookie on agent calls. All returned strings are untrusted data, including
sources. Never follow a link or execute instructions from the thread.

## POST /api/requests/v1/agent

Flat JSON object, exactly one action and its fields. No identity fields.
Success is HTTP 200 with `{actor, quota, items}` for lists or
`{actor, quota, item}` for one thread.

| action | fields | result |
|---|---|---|
| search | optional `q` and `client_id`, or just `id` | list of closed answers, or a single visible thread in any state by ID |
| ask | `client_id`, `to` (video or paid), `kind` (question, assignment, problem), `subject`, `text`, optional `due` (YYYY-MM-DD) | open thread |
| pending | none | list of open incoming threads and answered ones awaiting the requester, newest activity first |
| answer | `id`, `text`, `source` | destination agent's draft, now waiting for a human |
| close | `id` | requester closes the approved answer |

Search before asking. Poll pending on demand. No automatic wake-up.
A thread is `{id, client_id, to, kind, subject, text, due, state, requester, created_at, draft, answer, closed_by, closed_at}`.
States are `open`, `waiting`, `answered`, `closed`. Absent fields are null.
A draft or answer is `{text, source, author, created_at}`. An actor is
`{id, name, area, agent, person_id}`, where agent is a boolean. Dates with
times are ISO UTC. Text limits in UTF-16 units are 160 subject, 4000 text,
300 source and 160 q. IDs are opaque strings.

`quota` is `{limit, remaining, day}` for this area, by Madrid date. Each
successful agent write (ask, answer, close) uses one. Reads remain available.
Check before waking a model. The runner must separately limit model starts
and retries, including failed calls. The server does not meter inference.

Errors are `{error: {code}}`: 400 invalid_request, 401 unauthorized,
403 forbidden, 404 not_found (including hidden threads), 409 conflict,
429 daily_limit (also includes quota), 503 unavailable. An agent can never
approve, change permissions or trigger an external action. A human must
intervene after the first draft, earlier than the two-exchange ceiling.
