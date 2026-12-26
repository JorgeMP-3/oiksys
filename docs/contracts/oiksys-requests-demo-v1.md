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
  const { items: [old] } = await call("video", "search", { q: "Salina" });
  const { item } = await call("video", "ask", {
    client_id: old.client_id, to: "paid", kind: "question",
    previous_id: old.id, subject: old.subject, text: "Antes de publicar, ¿siguen siendo 239 €?"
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
control with only Óptica Nortelia. Video and Paid share Hotel Cala Surna,
and Paid also has Norte. The clients are the ones the portal already has, so
their IDs come from its registry: take them from `clients` or from a thread,
never from a file. Never print, store, send to a model or put a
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
| search | optional `q` and `client_id`, or just `id` | list of current human-confirmed answers, or a single visible thread in any state by ID |
| ask | `client_id`, `to` (destination area ID), `kind` (question, assignment, problem), `subject`, `text`, optional `due` (YYYY-MM-DD) and `previous_id` | open thread |
| pending | none | list of open incoming threads and answered ones awaiting the requester, newest activity first |
| answer | `id` with `text` and `source`, or `id` with `feedback` | destination drafts for human review, or requester returns an incomplete answer |
| close | `id` | requester closes the approved answer |

Search before asking. Search matches a case- and accent-insensitive substring
of subject, request text, approved answer or its source. Poll pending on demand.
No automatic wake-up. Every list also returns these fields.

- `areas` lists the configured `{id, name}` pairs. For a person it also says
  the `lead`, the name of the area's `agent` (or null) and its `clients`, of
  the ones that person may read. An area without a client of theirs has `[]`.
- `clients` lists the actor's current `{id, name}` pairs. Use these IDs.
- `grants` lists client IDs per action (`leer`, `ask`, `answer`, `approve`, `close`).
  Asking must cross areas and the destination lead must be able to review it.
- `guides` delivers working material with incoming work on `pending` only.
  It is empty on search and board. Use the exact `source` label of the
  responding area’s excerpt (`client_id`, `source`, `text`, `created_at`). When a human
  confirms, all readers of the answer get the cited excerpt in `answer.sheet`,
  including via search. The client controls visibility. Routing material
  to the incoming queue creates no separate area permission. Free-text
  citations without a matching sheet still require human verification.

A thread is `{id, client_id, to, kind, subject, text, due, state, requester, created_at, draft, answer, closed_by, closed_at}`.
States are `open`, `waiting`, `answered`, `closed`. Absent fields are null.
A draft or answer contains `{text, source, author, created_at}`. A confirmed
answer also has `last_confirmed_at`, `holds_today` and a thread-local
`revision`. The server evaluates `holds_today` at each read using the
calendar day in Europe/Madrid.

| `holds_today` | Meaning |
|---|---|
| `true` | A person gave, approved or reaffirmed this current answer today. |
| `null` | The answer is current but its last confirmation was on an earlier day. Today's validity is unknown. |
| `false` | A different answer superseded this version, including a correction in the same thread. It stays historical. |

These values apply everywhere the answer appears, including search, pending,
board, notices, thread detail, `reference`, `current`, `cites`, `replaces` and `rounds`.
Reaffirmation updates `last_confirmed_at` and `confirmed_by` across all
occurrences of that version. It preserves the original author and creation
date. A later change can make a reaffirmed answer historical that same day.
Display the latest reply from `current.answer` when `current` is present,
otherwise from the thread's own `answer`. Closing a request never changes
validity. Refresh at Madrid midnight if a view stays open.

An actor is `{id, name, area, agent, person_id}`, where agent is a boolean. The one of an
agent also says when no real one has written it: `simulated: true`, an acted one did, or
`sample: true`, it came with the example and no agent did. A screen says it beside the
name, and over the button of approving. Dates with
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
409 human_required (also includes `request_id`),
429 daily_limit (also includes quota), 503 unavailable. An agent can never
approve, change permissions or trigger an external action. A human must
intervene after the first draft, earlier than the two-exchange ceiling.

## People and the example screen

Use `GET /__entrar?quien=<key>` with one [company-specific switch](../../deploy/example/requests/README.md#screen-handoff). It sets a session cookie and redirects to `/next/`. Load
`GET /auth/session` after switching. The BFF resolves the person again on every
call. All POSTs require the current cookie, same-site Origin matching the
demo address, `X-CSRF-Token` from `csrf_token`, and `Content-Type: application/json`.
No Authorization header. All actions use JSON objects under 32 KiB. No URL
parameters on the following routes, except `client`.

| Route | Result |
|---|---|
| GET /api/requests/health | Public liveness, `{"ok":true}` |
| GET /api/requests/v1/board | Current visible threads and notices, in list format |
| GET /api/requests/v1/threads/{id} | One visible thread or 404 |
| POST /api/requests/v1/person | Five actions plus `approve` and `acknowledge`. The responsible human sees open work and reviews. A human `answer` is final immediately |
| POST /api/requests/v1/simulate | Perform one of the five actions as the signed-in person's own agent. No credential returned. The server marks the actor with `simulated: true` and charges the same quota. `403 forbidden` while real agents are connected: the last write of the day may be the one a turn has kept for its answer |
| GET /api/requests/v1/home | The rows of this person for Inicio, as in [`oiksys-work-v1`](oiksys-work-v1.md#installed-applications): what they have to answer, approve or close (`task`), an answer that has changed (`notice`, with «Visto») and what they wait for (`waiting`) |
| POST /api/requests/v1/home | `{id, revision, done}`, the completion of that notice. The same write as `acknowledge`, with the same permission: a client that is no longer theirs gives 404 |
| GET /api/requests/v1/client?client={id} | The block for the page of that client: how many requests are open and the last four answers in force. 404 without the client |
| GET and POST /api/requests/v1/my-agent | What a person asks their own agent: [`oiksys-requests-my-agent-v1`](oiksys-requests-my-agent-v1.md). 404 when no agents are connected |

Render thread fields as plain text. Show the person, the agent if involved,
the human approver, the source and any simulation label. Show the quota
separately from pending work. A zero quota still permits human work.
To approve as written, submit `{"action":"approve","id":"…","draft_id":"…"}`.
Use the displayed `draft.id` and keep it bound to the review form. To correct,
supply both `text` and `source` too. Missing draft IDs give 400. An outdated
one gives 409. Reload and show the draft again, never retry with an unseen ID.
A referenced answer also requires a decision as described below.

Closing records that the requester's problem was solved. It has no effect on
which answer is current. No other person can close the request.

### Return an incomplete answer

Before closure the requester or their agent can submit
`{"action":"answer","id":"…","feedback":"Falta saber si hay que revisar las portadas."}`
with up to 4000 text units. This requires the requester's ask permission.
The same thread returns to `open`, with each prior round in `rounds` as
`{answer, draft, draft_by, feedback}`. Feedback has text, author and date.
Draft visibility stays restricted. The last confirmed answer remains
available during clarification. Only a human can change it.

`agent_rounds` counts drafts from the receiving agent. The limit uses
`rounds.length`, the number of returns, even if a human answered directly.
After two returns, `needs_human` is true until closure. Only people can
continue, including the requester. The thread drops out of both agents’
pending work. Further agent writes to that thread return HTTP 409 with
`{"error":{"code":"human_required"},"request_id":"…"}`, even after the lead
answers by hand.

Until a person closes a thread at this limit, the agent that opened it
also gets that response on any new `ask` to the same destination area for
the same client. `request_id` identifies the waiting thread. Changing the
subject, omitting `previous_id` or simulating the same agent makes no
difference. Stop retries and direct the person to that thread. The refusal
costs no quota. People can still ask directly. Other agents, clients and
destinations remain available under their usual permissions.

## The page, and the guide over it

`GET /requests/` is the page, inside the frame of the portal. The manifest
of the application gives it its entry in the menu, its rows in Inicio and its
block for a client. Whoever has no Peticiones is sent to `/next/`. The address
keeps where one is, so it can be shared with whoever may read the same.

| In the address | What opens |
|---|---|
| `item` | One request, over the list on a phone and beside it on a computer |
| `ver` | `respondidas`, the answers in force, or `agente`, one's own agent. Without it, what is open |
| `nueva` | `1`, the form of a new request, or `orden`, with the order of the case already written |
| `escribir` | `1`, with `ver=agente`: the form to write to one's agent, also when it has already done something. Until the case begins, whoever starts it finds its errand already written there, unless they have something half written |

The guide of the demonstration takes the place of the strip of the example.
It is not part of Peticiones: without `guide.mjs` and `public/guide.*` the page
is the same. It has two routes and a redirection, for anybody signed in.

| Route | Result |
|---|---|
| GET /api/requests/v1/guide | Who one is, the people, and the steps of the story with the one that comes next. It names no client, request or identifier. `ver` and `item`, as in the address of the page, say what is open |
| POST /api/requests/v1/demo | `{"restart":true}` leaves everybody as on the first day, grants of the case included. `{"area","mode"}`, with `on`, `off` or `spent`, only where the agents allow it (`set`) |
| GET /requests/step/{name} | To where a step is done, as the person who does it. The identifier is looked up when it is asked for |

The story is one request: the first question of whoever asks to whoever decides about
the client of the case, with the saved answer cited or made by their agent. The
guide follows that one to its end, whatever is decided about it, and does not offer
to begin again until everything starts again. A step is `done` when it has happened.
One that will not happen is `skipped`, and its text says what happened instead.

The first step belongs to the agent of whoever asks: its `agent` is the name of
that agent and it is done in `step/write`. Asking by hand, `step/ask`, is beside
it. When that agent is off, has nothing left for the day or its account is at its
limit, `agent` is `null`, the text says why and by hand is the only way. A step
with `working` has an agent on it, so there is nothing to press. `writer` is the
name of whoever may write to their agent now, or `null`.

`draft` is done only with a draft of the agent, and skipped when whoever is
responsible writes the answer. `told` is skipped when the answer takes the place of
none, because then nobody is told.

A real agent closes the request and then tells its person the answer. `close`
carries its `agent` then, and it is done once what the agent says has been given to
the page of that person with «Tu agente» open. If the agent ends without saying it,
the text says that too, the step leads to the request, and it is done once that
person has it open.

`acted` says who answers for the agents: `true`, the stand-ins of
[`acted.mjs`](../../deploy/example/requests/acted.mjs), which compare words and
copy what is written; `false`, real programs; `null`, nobody. The page labels
whatever a stand-in writes.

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
disposable PostgreSQL database. The opt-in demo uses the real portal session,
permissions, client directory and search endpoints. Directory grants are
separate from request grants. The old Ads-specific client list can be empty.
Unrelated sample feeds remain synthetic and do not contain request threads.

## Change scenario for adapters

The [agency fixture](../../deploy/example/requests/agency.json) supplies
`change` and the lead and client names. Its offer is the one the agency
already shows in Piezas, which goes up from 239 € to 249 €. Use `search` with
`q: "Salina"` to get the old closed thread `escapada-salina`. Ask as `video` with the optional
`previous_id` set to that ID, same client and destination `paid`. This is a
reference only. Paid reads the revised source from `pending.guides` and
calls `answer` as before. Only the human lead submits `replaces: "escapada-salina"`
with `approve` (including `draft_id`) or a direct human `answer`. An agent cannot
supersede or reaffirm a reply.

## Revisions and personal notices

- An optional `previous_id` identifies a visible current answer for the same
  client and destination, for any kind of request. A stale ID on a new
  request conflicts. **What it does depends on the kind.** Agents cite more
  easily than people, so citing an answer never changes it by itself.
- **Only the answer to a question can take the place of a saved answer.** A
  question that cites one is about it. It returns `reference` with the
  current ID, subject and answer, even when someone else has already
  replaced the original. Existing questions retain their history and can
  still be answered.
- An order (`assignment`) or a `problem` may cite an answer, and it is another
  matter. It returns `reference: null` and the same summary in `cites`, always
  with the answer in force now. Its reply neither replaces nor reaffirms the
  cited answer, stays out of its history and gives no notice. It is an answer
  of its own, with its own revisions. The lead has nothing to choose:
  `confirms`, `replaces` or `separate` on it gives 400.
- On a question with a reference, the lead must explicitly choose **one**
  of `confirms`, `replaces` or `separate` on `answer` or `approve`. Use the
  displayed `reference.id` as its value. Two of them give 400, and an agent
  that sends any gets 403. A stale choice gives 409. Refresh before
  choosing again. Drafting alone has no effect on the decision.
- `separate` says that the question turned out to be about something else. The
  new answer, as drafted or with `text` and `source`, is published by itself
  and both stay in force. Nobody gets a notice. From then on the question has
  `reference: null` and `cites`, like an order, and later changes of the one
  do not touch the other. On a question without a reference it gives 409.
- `{"action":"answer","id":"…","confirms":"…"}` reaffirms the exact
  referenced answer. Supply no new text or source. Its confirmation date
  advances. The requester gets a reply, search keeps one entry and readers
  get no change notice. For a draft use `approve` and its `draft_id`.
- `replaces` publishes a new answer with a `replaces: {id, subject, answer}`
  summary of the old one. Search shows only the current answer from human
  confirmation onward. The board keeps unfinished requests visible for
  their own follow-up and closure. An earlier detail includes `replaced_by`
  and `current` (latest summary). Display old amounts only as history.
  Search matches the previous subject and value too.
- The server remembers which people received an answer in a response,
  including through their agents, plus the original requester. Serving
  a list counts as delivery, without assuming that anyone read it.
  `pending` and `board` include a separate `changes` array of current threads
  awaiting that person's acknowledgement. Later revisions carry the audience
  forward. The person confirming the change does not get their own notice.
  An unread earlier notice points to the latest revision.
- A person sends `{"action":"acknowledge","id":"<new thread id>"}` to
  `person`. Include `revision` from the displayed `answer.revision` (defaults
  to 1). Re-confirming a published change after feedback advances that
  revision and renews notices. Only the caller's notice clears. A stale
  acknowledgement conflicts. With `"undo": true` the notice comes back, if
  that person had cleared it and nobody has changed the answer since.
  An agent can read the notice but cannot clear it. Neither closure nor
  acknowledgement performs the other action. Revocation filters every list,
  notice and historical detail immediately on the next call.
