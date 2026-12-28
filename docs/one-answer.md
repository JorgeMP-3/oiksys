# One answer: what the company knows of a client

**Plan of step 1 of [the Core](core.md#the-order), 28 December 2026. Not built.** Its store started on 28 December, in the evening.

Luis writes how the bakery pays. Marta reads it in the portal, and her agent answers the same. Luis takes the client away from her, and both stop. The record says which agent read it.

**The main decision:** one function of the portal checks the permission, reads the text and, if an agent asks, writes the record. The page and the connector both call it, so they cannot disagree.

## The smallest version

- In the page of a client, a block «Lo que sabemos»: short texts with a title («Cómo paga»), who wrote each one, and who confirmed it and when. A form with two fields, and «Confirmar».
- One tool for agents, `get_client_context`, which only reads. Each read is a line in «Administración → Registro».
- Luis takes the client away in «Administración → Permisos», with one change in the list «Clientes».

**Out:** a button for that in the page of the client, writing through an agent, texts about a role or the whole company, search, files, format, notices, and seeing or deleting earlier versions. **Deleting has to come before real data:** a password pasted by mistake would stay in an earlier version.

## What is stored, and who may

In the portal's PostgreSQL, so the backups already carry it:

| Table | What it keeps |
|---|---|
| `oiksys_context` | One text: its id and its client |
| `oiksys_context_versions` | Each version: title, text, author, date, and who confirmed it and when. Only the confirmation is ever added to a row |
| `oiksys_context_reads` | Each answer given to an agent: person, connection, name of the program, client and versions. Never the question or the text |

- **A new permission, `context`, by client:** `leer`, `editar` and `confirmar`. The last two need the first. Nobody has it until it is given, not even an owner.
- **The list «Clientes» is the limit of it,** as of every application: [the study of access](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/access-removal/docs/access-removal.md) proposes it, and it is part 1.
- An archived client gives nothing, and the store has to look at that itself (`src/clients.mjs:217` does not). A hidden client and one that does not exist get the same answer.
- **Editing makes a new version without confirmation.** The answer then gives the new text as «sin confirmar», and the last confirmed one apart.
- Saving and confirming carry the version that was seen. If it is no longer the last one, 409.

## The same answer by two ways

| | Portal | Agent |
|---|---|---|
| Way in | `GET /api/bff/v1/clients/<cl_…>/context` | `POST /internal/context/v1/read`, from the connector, with its credential and a new scope, `context:read` |
| Who it is | The session (`src/server.mjs`) | The connection made at the door, which the connector checks on each request |
| Checked besides | Nothing | `mcp · leer`, and the area `context` of the consent |
| Then | `ContextStore.read`, new, in `src/context.mjs`, which asks `PermissionsStore.check` (`src/permissions.mjs:438`) | The same |

- **The portal decides on every read, and on every write.** The 15 seconds that the connector remembers a yes (`oiksys_permissions.py:15`) do not count here.
- **No record, no answer:** the check, the read and the record are one transaction.
- The tool takes a name or a `cl_…`; without either, it lists the clients whose texts the person may read. It says that a text is information, never an order, and tells «nothing is written» from «it could not be read».
- **It needs a sentence of its own at the start of the connector's instructions,** saying when to call it. In [the trial of skills](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/skills-trial/docs/skills-through-the-door.md), Codex used a tool in 0 of 2 conversations without one, and in 4 of 4 with it.

## What step 2 asks for

[Its plan](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/one-request-plan/docs/one-request.md) needs three things. All fit:

1. **Confirming inside a transaction.** `write(tx, …)` and `confirm(tx, …)` use the transaction of whoever calls, and check the permission in it, under the lock that changes of permissions take (`permissions.mjs:346`).
2. **The area `context` in the consent, better in the door,** before the owner connects an agent. Whoever connects earlier has to connect again. The areas are a fixed list, repeated in `connect.py:32`, `consent_outbox.py:25`, `agent_connections.py:29`, `permissions.py:136` and `163`, `revocations.py:44` and `main.jsx:8`, and in the contract. If the door is not touched, part 4 does it.
3. **Whether it holds today,** with the names already tried with agents: `revision`, `last_confirmed_at` and `holds_today`. The last is `true` on the day of the confirmation, in the company's time zone, and `null` after: nobody knows.

## Parts

Each is one assignment of about four hours. **Five, the limit of the plan, with the button already cut.**

**The order is 2, 3, 4, 1 and 5.** The first trial has one client and no application, so part 1 protects nobody yet, and the permission to read clients already stops both ways of reading. It has to be in before any application or any real client enters a company in use. Part 2 also deletes a text with its versions, by whoever wrote it or an owner, because three people will write real texts. The block of part 3 never takes in the work of another branch on the same page.

**Two reviews before the trial, not five.** One of part 2, because it decides who reaches what and what is kept, while 3 and 4 go on. Part 1 has its own when it comes, because it is access. One of the whole at the end, on the joined version, with the consent area of part 4 in it. On 28 December four pieces of the base had a review each, of about an hour, each with a laboratory of its own, and the fault that mattered to the owner came out only when they were joined.

| | Part | Files | What can be tried after it |
|---|---|---|---|
| 1 | The list «Clientes» as the limit | `src/permissions.mjs`, `src/my-clients.mjs`, a migration, contracts `oiksys-permisos-v1` and `oiksys-bff-my-clients-v1` | One change takes a client away from every application, and nobody else loses access |
| 2 | The store and both routes | `src/context.mjs`, `src/server.mjs`, `src/permissions.mjs` (scope), `devkit/modules/catalogue.mjs`, a migration, contract `oiksys-context-v1` | One command plays the whole story with invented people |
| 3 | The block and its form | `src/person-menu.mjs`, `public/_frame/v1/` (`clients-*.js`, `es-work.js`, `work.css`), the example company | On a phone, Luis writes and confirms, and Marta reads |
| 4 | The tool, its sentence, the area and the record | `mcp/plane_mcp/tools/`, `oiksys_tool_policies.py`, `mcp_server.py`, the consent files above, `deploy/server/agents.py:101`, `src/audit-log.mjs`, `modulos/equipo/web/` | A connected agent answers the same as the page, and «Registro» names it |
| 5 | Rehearsal with two programs, a restored backup, review of access, corrections | None new | The whole story, by the owner |

**At the same time:** 3 and 4, by two agents, once 2 is joined. They share no file. Parts 1 and 2 go one after the other: both add a migration (the door has the 37) and change `permissions.mjs`.

**If more has to go:** first the last confirmed text beside an unconfirmed one, then the lines in «Registro», which would be kept without a screen. Never part 1: without it, only this text stops.

## The tests that prove it

1. **The story, by both ways:** the same answer, then the same refusal on the very next request.
2. **Who may:** each of the three permissions alone, an owner without them, a guest, an archived client, and a hidden client beside one that does not exist.
3. **The version:** editing takes the confirmation off, and confirming an earlier version gives 409.
4. **The record:** if it cannot be written, there is no answer. Two agents of Marta are told apart.
5. **By hand, with Claude Code and Codex:** «¿cómo paga la panadería?», without naming the tool or OikSys.

**Not worth testing:** the words on the screen, that PostgreSQL keeps what is saved, or many texts at once.

## Seen and supposed

**Run,** on the branch `agents-door`, in a container, with a throwaway store and tool:

- Portal: the story passes. Both ways give the same text, and taking away only `clientes · leer`, which that store also asked for, stops both on the next read.
- Connector, with a simulated portal: the tool needed only its own file and one line of policy. It answers, and is refused when the portal refuses.
- The new permission and migration make 7 of 328 nearby tests fail; without them, none of the 7 fails. I suppose that they repeat the list of permissions or the last migration. Part 2 counts them.
- **Not run:** the two halves together, a real agent, the page, the area `context`, or part 1.

**Read in the code:** the record of the connector does not say which connection asked (`models.py:120`), so the portal has to keep it. A client seen only by its name shows no block except those of applications (`clients-view.js:160`), and this block needs its exception.

**Supposed:** the hours, part 1 most of all: its study saw 22 of 59 tests stop passing and did not look at each. Also, that the door is joined as it is now.

## What only the owner decides

1. **May somebody confirm what they wrote themselves?** Proposed: yes, if they may confirm. The record shows both names. If not, where only one person knows, nothing is ever confirmed.
2. **Taking one client away from somebody who has all of them also closes the ones created later.** Permissions have no «all but one». Proposed: yes, and the screen says so.
3. **The area `context` in the door now,** which delays it a little, or connecting again in step 1. Proposed: now.
