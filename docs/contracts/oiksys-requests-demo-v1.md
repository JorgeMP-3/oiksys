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
      body: JSON.stringify({ ...args, action })
    });
    return response.json();
  };
  const { items: [old] } = await call("video", "search", { q: "Brisa Line" });
  const { item } = await call("video", "ask", {
    client_id: "cl_00000000000000000000000001", to: "paid", kind: "question",
    previous_id: old.id, subject: "Cuota de Brisa Line", text: "Antes de publicar, ¿siguen siendo 239 €?"
  });
  const { items, guides } = await call("paid", "pending");
  const task = items.find(row => row.id === item.id);
  const { text, source } = guides.find(g => g.client_id === task.client_id);
  await call("paid", "answer", { id: task.id, text, source });
} finally { await demo.close(); }
```

Use `startRequests({ company: "workshop", port: 0 })` for the workshop. Its
agent account keys are `carpentry` and `office`. Keys come from the company’s
area assignments. The default example is the agency.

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

See [the screenless walkthrough](../../deploy/example/requests/README.md) to
try both sides of the exchange, withdraw a permission and check the result.

## POST /api/requests/v1/agent

Flat JSON object, exactly one action and its fields. No identity fields.
Success is HTTP 200 with `{actor, quota, items}` for lists or
`{actor, quota, item}` for one thread.

| action | fields | result |
|---|---|---|
| search | optional `q` and `client_id`, or just `id` | list of current answers (closed or approved replacements), or a single visible thread in any state by ID |
| ask | `client_id`, `to` (destination area ID), `kind` (question, assignment, problem), `subject`, `text`, optional `due` (YYYY-MM-DD) and `previous_id` | open thread |
| pending | none | list of open incoming threads and answered ones awaiting the requester, newest activity first |
| answer | `id` with `text` and `source`, or `id` with `feedback` | destination drafts for human review, or requester returns an incomplete answer |
| close | `id` | requester closes the approved answer |

Search before asking. Search matches a case- and accent-insensitive substring
of subject, request text, approved answer or its source. Poll pending on demand.
No automatic wake-up. Every list also returns these fields.

- `areas` lists the configured `{id, name}` pairs.
- `clients` lists the actor's current `{id, name}` pairs. Use these IDs.
- `grants` lists client IDs per action (`leer`, `ask`, `answer`, `approve`, `close`).
  Asking must cross areas and the destination lead must be able to review it.
- `guides` delivers working material with incoming work on `pending` only.
  It is empty on search and board. Use the exact `source` label of the
  relevant excerpt (`client_id`, `source`, `text`, `created_at`). When a human
  confirms, all readers of the answer get the cited excerpt in `answer.sheet`,
  including via search. The client controls visibility. Routing material
  to the incoming queue creates no separate area permission. Free-text
  citations without a matching sheet still require human verification.

A thread is `{id, client_id, to, kind, subject, text, due, state, requester, created_at, draft, answer, closed_by, closed_at}`.
States are `open`, `waiting`, `answered`, `closed`. Absent fields are null.
A draft or answer contains `{text, source, author, created_at}`. A confirmed
answer also has `last_confirmed_at`, `holds_today` and `revision`. Treat it as
what was true on that date. `holds_today: null` means nobody has confirmed
continued validity since. An explicitly replaced answer has `holds_today: false`.
Do not infer present validity from the author or closure date. An actor is
`{id, name, area, agent, person_id}`, where agent is a boolean. Dates with
times are ISO UTC. Text limits in UTF-16 units are 160 subject, 4000 text,
300 source and 160 q. IDs are opaque strings. A thread also has these fields.

- `sample` marks the seeded examples. Scripted and model-driven calls
  with real demo credentials look alike. The runner must label which it used.
- `draft_by` preserves attribution. Only the draft author and the authorized
  reviewer see `draft`. Other readers receive null even after closure.
- `next_action` is the action available to this actor on this thread, or null.
  Show pending work in `items` and personal notices in `changes`. A thread can
  require both acknowledgement and closure. Clearing or changing a
  session must discard all previous lists, badges, search and detail results.
  Refresh on focus and after writes. Never cache or index these replies elsewhere.

`quota` is `{limit, remaining, day}` for this area, 20 per Madrid day. Each
successful agent write (ask, answer, close) uses one. Reads remain available.
Check before waking a model. The runner must separately limit model starts
and retries, including failed calls. The server does not meter inference.

Errors are `{error: {code}}`: 400 invalid_request, 401 unauthorized,
403 forbidden, 404 not_found (including hidden threads), 409 conflict,
429 daily_limit (also includes quota), 503 unavailable. An agent can never
approve, change permissions or trigger an external action. A human must
intervene after the first draft, earlier than the two-exchange ceiling.

## People and the example screen

Use `GET /__entrar?quien=<key>` with one [company-specific switch](../../deploy/example/requests/README.md#screen-handoff). It sets a session cookie and redirects to `/next/`. Load
`GET /auth/session` after switching. The BFF resolves the person again on every
call. All POSTs require the current cookie, same-site Origin matching the
demo address, `X-CSRF-Token` from `csrf_token`, and `Content-Type: application/json`.
No Authorization header. All actions use JSON objects under 32 KiB. No URL
parameters on the following routes.

| Route | Result |
|---|---|
| GET /api/requests/health | Public liveness, `{"ok":true}` |
| GET /api/requests/v1/board | Current visible threads and notices, in list format |
| GET /api/requests/v1/threads/{id} | One visible thread or 404 |
| POST /api/requests/v1/person | Five actions plus `approve` and `acknowledge`. The responsible human sees open work and reviews. A human `answer` is final immediately |
| POST /api/requests/v1/simulate | Perform one of the five actions as the signed-in person's own agent. No credential returned. The server marks the actor with `simulated: true` and charges the same quota |

Render thread fields as plain text. Show the person, the agent if involved,
the human approver, the source and any simulation label. Show the quota
separately from pending work. A zero quota still permits human work.
To approve as written, submit `{"action":"approve","id":"…"}`. To correct,
supply both `text` and `source` too. Only the requester or their agent can
close. A duplicate draft, review or closure in the same round conflicts.

### Return an incomplete answer

Before closure the requester or their agent can submit
`{"action":"answer","id":"…","feedback":"Falta saber si hay que revisar las portadas."}`
with up to 4000 text units. This requires the requester's ask permission.
The same thread returns to `open`, with each prior round in `rounds` as
`{answer, draft, draft_by, feedback}`. Feedback has text, author and date.
Draft visibility stays restricted. The last confirmed answer remains
available during clarification. Only a human can change it.

`agent_rounds` counts drafts from the receiving agent. After two returned
agent drafts, `needs_human` is true on the open request. It appears in the
lead's pending work and drops out of the agent's. A third agent draft
returns 409 `human_required`. The lead answers directly. Reviewing a draft
does not reset the cap. This limit is independent of the daily quota.

## Authority and lifetime

This example adds an API-only installation application. The same portal
[permission store](oiksys-permisos-v1.md) checks local team membership,
role eligibility, templates and exceptions on every read and write. The
demo assignment ends when a person leaves their role. Each operation uses
the active client registry, application read scope and, for writes, the
corresponding application action. Directory visibility alone grants nothing.

A delegated agent also needs its own active subject, a client read grant
and the person's `mcp.leer`. Writes need the person's `mcp.editar` as well.
There is no autonomous write grant. The application limits delegation to
its three transitions and checks both scopes in the same snapshot. No
connector, personal tool token, shell write, identity service or production
endpoint is enabled. Never publish this passwordless demo on a public host.

Threads, quotas and credentials last for one server process. Restarting
clears them. The real registry and permissions live in the example's
disposable PostgreSQL database. The example's unrelated simulated feeds,
global search, notifications and client pickers do not contain this board.

## Change scenario for adapters

The [agency fixture](../../deploy/example/requests/agency.json) supplies
`change` and the lead and client names. Use `search` with `q: "Brisa Line"`
to get the old closed thread `brisa-line`. Ask as `video` with the optional
`previous_id` set to that ID, same client and destination `paid`. This is a
reference only. Paid reads the revised source from `pending.guides` and
calls `answer` as before. Only the human lead submits `replaces: "brisa-line"`
with `approve` or a direct human `answer`. An agent cannot supersede a reply.

## Revisions and personal notices

- An optional `previous_id` on a question must identify a visible, closed,
  current answer for the same client and destination. Stale references
  conflict. Only the responsible human can declare a replacement, by
  submitting `replaces` with the exact previous ID on `approve` or `answer`.
  It must match the reference if there is one. Sending a reference alone
  never invalidates an answer.
- The replacement takes effect on confirmation, even before the requester
  closes. Search and board omit obsolete threads. The new one includes
  `replaces: {id, subject, answer}`, with the old text, source, author and
  date. The new `answer` carries the same fields. A historical detail lookup
  includes `replaced_by` (next ID) and `current` (latest summary). Display
  the old amount only as history. Search also matches the previous subject
  and value.
- The server remembers which people received an answer in a response,
  including through their agents, plus the original requester. Serving
  a list counts as delivery, without assuming that anyone read it.
  `pending` and `board` include a separate `changes` array of current threads
  awaiting that person's acknowledgement. Later revisions carry the audience
  forward. An unread earlier notice points to the latest revision.
- A person sends `{"action":"acknowledge","id":"<new thread id>"}` to
  `person`. Include `revision` from the displayed `answer.revision` (defaults
  to 1). Re-confirming a published change after feedback advances that
  revision and renews notices. Only the caller's notice clears. A stale
  acknowledgement conflicts.
  An agent can read the notice but cannot clear it. Neither closure nor
  acknowledgement performs the other action. Revocation filters every list,
  notice and historical detail immediately on the next call.
