# Try Peticiones without a screen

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

- **Agency** · Inés asked about Brisa Line last week. Lucía's agent finds the
  approved 239 € fee and asks whether the approved pieces still hold. Paid's
  agent cites the revised offer. Marta confirms 225 € and explicitly replaces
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
node --test --test-concurrency=1 --test-global-setup=test-support/tmp.mjs tests/requests-demo.test.mjs tests/requests-workshop.test.mjs
```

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
and `clients: ["cl_00000000000000000000000001"]`.

## Screen handoff

For the agency run `node deploy/example/requests/start.mjs`. For the workshop
run `REQUESTS_COMPANY=workshop PORT=4394 node deploy/example/requests/start.mjs`.
To use adapters, call [startRequests](../../../docs/contracts/oiksys-requests-demo-v1.md)
from their trusted runner instead. Run one instance per process.
The normal start commands remain unchanged. This branch adds no screen.

| Company | Switch at /__entrar?quien= | Person | Assignment |
|---|---|---|---|
| Agency | video | Lucía Prado | Vídeo, Sur |
| Agency | paid | Marta Gil | Paid media, Sur |
| Agency | colleague | Inés Río | Vídeo, Sur, no agent |
| Agency | accounts | Hugo Sáez | Cuentas, Norte only |
| Agency | dueno | Olga Ejemplo | Demo administrator for changing grants, no board identity |
| Workshop | empleado | Mateo Lino | Carpintería, Librería Papel de Río |
| Workshop | dueno | Lucía Roble | Oficina and workshop owner |
| Workshop | colleague | Olivia Pino | Carpintería, no agent |
| Workshop | delivery | Leo Fresno | Reparto, Café de la Plazuela only |

Use the [people endpoints and simulation labels](../../../docs/contracts/oiksys-requests-demo-v1.md#people-and-the-example-screen).
A new answer changes the request history and personal notices only. It never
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
