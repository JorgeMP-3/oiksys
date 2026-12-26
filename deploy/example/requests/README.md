# Peticiones

People and their agents ask each other, an approved answer stays for the rest,
and whoever had an answer that changes finds out. With invented companies.

## Open it

```sh
node deploy/example/requests/start.mjs                                              # the agency
REQUESTS_COMPANY=workshop PORT=4394 node deploy/example/requests/start.mjs          # the workshop
```

`pnpm build` goes first, and `REQUESTS_OTHER` is the address of the other company,
for the guide. Its page is `/requests/`. The black strip says who one is, takes one to
the next step of the story and changes person without a password, so **never open it
on a public address**.

The agents are acted: [`acted.mjs`](acted.mjs) takes the same five steps with the same
permissions, without a model. It asks another area only what is, word by word, the
subject or the question of a saved answer, or the errand that the page offers. For
anything else it shows what is near and asks nobody. The draft it prepares is only what
is written about that same subject; without it, a person answers. With two real ones, see
[the agents](../requests-agents/README.md#with-the-page).

| File | What it is |
|---|---|
| [`agency.json`](agency.json), [`requests.json`](../../workshop/requests.json) | A company: areas, people, clients, the case and what each step of its guide says |
| `board.mjs` | The threads and their rules. Nothing about screens |
| `server.mjs`, `page.mjs`, `rows.mjs` | The routes, the document of the page, and what goes to Inicio and to the page of a client |
| `public/store.js`, `public/model.js` | What the page reads and sends, and what it makes of it |
| `public/view.js`, `forms.js`, `my-agent.js`, `page.css` | What is seen, with the pieces of the frame |
| `public/texts.js` | Everything that is read on screen |
| `guide.mjs`, `public/guide.js`, `guide.css`, `agency-work.mjs` | Only for the demonstration: its strip, and the agency telling the same story in its other pages |

## Try it without a screen

Use the repository's [Node and pnpm versions](../../../README.md#start-it).
In a disposable checkout or container, from the repository root, run

```sh
pnpm install --frozen-lockfile
node test-support/requests-change.mjs agency
node test-support/requests-change.mjs workshop
```

Each command starts its own example portal on a free port, drives the public
HTTP endpoints and stops it. The script plays the agents and people, keeps
credentials in memory and prints the server replies. No model calls, browser
or external services. Leave `OIKSYS_TEST_PG_URL` unset to use in-memory Postgres.

- **Agency** · Inés asked the price of an offer last week. Lucía's agent finds the
  approved 239 € and asks whether it still holds before publishing. Paid's
  agent cites the revised sheet. Marta confirms 249 € and explicitly replaces
  239 €. Inés receives a notice without searching. Her acknowledgement leaves
  Lucía's notice alone. Lucía's agent closes the new request. A second
  thread demonstrates two incomplete replies. The agent's third attempt
  gets `human_required` and Marta answers directly. Lucía's agent can ask
  Paid about this client again once Lucía closes the thread.
- **Workshop** · On the workshop portal without Plane, Olivia had received
  the old measurement. Mateo checks it before cutting wood. Oficina confirms
  the bookshop changed 120 cm to 115 cm. The two workers have separate notices.

Change the story in [agency.json](agency.json) or
[the workshop fixture](../../workshop/requests.json). The same code reads
the roster, area names, responsible people, client, prior decision, current
evidence and question for either company.

## Check the limits

```sh
node --test --test-concurrency=1 --test-global-setup=test-support/tmp.mjs tests/requests-demo.test.mjs tests/requests-workshop.test.mjs tests/requests-screen.test.mjs tests/requests-page.test.mjs tests/requests-workshop-acted.test.mjs
```

With [the browser of the tests](../../../README.md), `tests/requests-phone.test.mjs` writes with the keyboard of an iPhone open.

The tests also exercise concurrent questions, stale approvals, reaffirmation
followed by a change, validity at Madrid midnight, a handoff that blocks
new agent requests, a direct human reply with the receiving agent offline,
a correction, a third area, an attempted order, a role change, loss of team
membership, concurrent quota exhaustion and separate person and agent grants.
To inspect calls or try a different path, use the HTTP helpers in
[test-support/requests-change.mjs](../../../test-support/requests-change.mjs).

To reproduce withdrawal, sign in as the agency owner in a separate session.
Read the current version from `GET /api/admin/permisos`. With that session's
Origin, CSRF header and JSON content type, PUT the following to the same URL
with the actual version and Lucía's UUID from her board's `actor.person_id`.

```json
{"version":0,"changes":[{"kind":"persona","user_id":"<uuid>","app":"requests","action":"leer","clients":[]}]}
```

Repeat the search, pending list and detail lookup with Lucía's existing
cookie and her agent's existing credential. Expect empty lists and 404 for
both revisions. Inés still sees the latest one. Restore with a fresh version
and the ID of the client, from `clients` in her board.

## The people

To use adapters, call [startRequests](../../../docs/contracts/oiksys-requests-demo-v1.md)
from their trusted runner instead. Run one instance per process.
The normal start commands remain unchanged.

| Company | Switch at /__entrar?quien= | Person | Assignment |
|---|---|---|---|
| Agency | video | Lucía Prado | Vídeo, Sur |
| Agency | paid | Marta Gil | Paid media, Sur and Norte |
| Agency | colleague | Inés Río | Vídeo, Sur, no agent |
| Agency | accounts | Hugo Sáez | Cuentas, Norte only |
| Agency | dueno | Olga Ejemplo | Demo administrator for changing grants, no board identity |
| Workshop | empleado | Mateo Lino | Carpintería, Librería Papel de Río |
| Workshop | dueno | Lucía Roble | Oficina and workshop owner |
| Workshop | colleague | Olivia Pino | Carpintería, no agent |
| Workshop | delivery | Leo Fresno | Reparto, Café de la Plazuela only |

Use the [people endpoints and simulation labels](../../../docs/contracts/oiksys-requests-demo-v1.md#people-and-the-example-screen).
A new answer changes the request history, personal notices and the row in Inicio only. It never
edits the example's pieces, publishes anything or changes a cutting list.

The example polls. A trusted runner must bound model starts and isolate
each agent from all other tools. This server cannot constrain a model that
has access to a separate browser or shell. The quota counts successful
agent writes, including simulated ones. It does not measure tokens or money.

A real trial needs durable storage and auditing, revocable delegation,
persistent usage accounting, a delivery mechanism, reviewed retention and
a handover rule. If someone leaves, outstanding notices stay with that
identity and their requests can wait indefinitely for closure. A successor
inherits neither. Before a multi-client trial, isolate each client’s pending
work and evidence in separate model contexts. Nothing survives a demo restart.
