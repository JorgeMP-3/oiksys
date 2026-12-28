# Where access stays after a client is taken away

Study of 28 December 2026, on `integration` (`a86e9bd7`). It prepares rule 3 of [the Core](core.md#proposed-rules). The product is not changed.

**The answer:** «take this client away from this person» does not exist. There is one permission for each application and action, each closed apart. The list «Clientes» is one more of them and rules none of the others. Nothing remembers that a client was taken away, so a later change of the role can give it back.

**Known by:** *test*, a test of [`tests/access-removal.test.mjs`](../tests/access-removal.test.mjs), which fails today on purpose · *tried*, run once with invented data and not kept · *read*, only read in the code.

## The places

| Place | Today | Known by | Serious | Smallest correction |
|---|---|---|---|---|
| **List «Clientes»**, `src/my-clients.mjs:35-37` | Four reasons list a client: the list itself, `anuncios`, `crm` or the project in Plane. Taking the first away leaves the other three | test 1 | **High** | The list is the limit of the rest (below) |
| **Each application**, `src/permissions.mjs:404-411` | Each keeps its own clients. Out of the list, Marta still reads and edits in Anuncios, CRM and Plane | test 1 | **High** | The same |
| **Edit without read**, `src/permissions.mjs:438` | Inside one application, taking `leer` away leaves `editar`. Her agent cannot open a task and can still change it (`mcp/plane_mcp/mcp_server.py:884-887`). Citas does ask for both | tried | **High** | The same |
| **A later change of the role**, `src/permissions.mjs:406` | An exception covers one application and action. If the role gets another application for every client, the client comes back | test 2 | **High**, nobody notices | The same |
| **An administrator**, `src/permissions.mjs:181` | `admin` widens its own template to every client. Another role that administers cannot, but it widens `admin` and then takes that role (`src/roles.mjs:106`). Either can give every client to an agent of the company | test 3, tried | **High** once somebody else administers | Only the owner changes the roles that administer (also in `src/admin-settings.mjs:95`), who has them, their permissions and those of the agents of the company |
| **Pages fed by Plane** (Plan, Piezas, Resultados), `src/server.mjs:1771`, `src/my-pieces.mjs` | Plane decides, with the person's own account. The portal does not look at its permissions | read | **High** with Plane, none without it | Filter by the list, or take the person out of the project |
| **Passes to the built-in applications**, `src/identity/routes.mjs:134`, `src/config.mjs:194` | With Plane, the pass carries by default the projects of Plane and not the clients of Administración | read | **High** with Plane | Turn `OIKSYS_BFF_CLIENTES_PANEL=1` on before connecting Plane |
| **Webs**, `src/server.mjs:226`, `src/webs.mjs:103` | Out of the Plane project, a key still publishes until its owner opens the portal. A preview opens for anybody with its address, by design | tried | Medium | Ask for the client each time the key is used |
| **The connector's memory**, `mcp/plane_mcp/oiksys_permissions.py:236` | A yes lasts up to 15 seconds: yes after 14, no after 16. Lists ask each time | tried | Low | Step 1 asks without memory (`snapshot`) |
| **Agents of the company**, `src/permissions.mjs:291` | They have clients of their own. Taking one from Marta does not take it from them. Talking with a person, they are limited to what that person reads in Plane | tried, read | Medium, from step 5 | Show it when a client is taken away |
| **Status summary for agents**, `mcp/plane_mcp/agent_principal.py:250` | One file with every project, the same for whoever asks. Off by default | read | **High** if turned on | Leave it off until it filters by client |
| **Restoring a backup**, `docs/install.md:226` | What was taken away after the backup comes back. The door already solves it for agents, by cutting all of them | read | **High**, rare | After a restore, the portal opens only for the owner until they review who has what |

**Smaller ones.** A permission can hold the `cl_…` and the Plane project of one client: taking one out leaves the other (`src/permissions.mjs:39`, tried). An administrator always sees the name of every client (`src/server.mjs:1469`, read) and can invite a second account. An archived client leaves the lists, but «may they?» still says yes (`src/clients.mjs:217`, tried). An action already confirmed is tried again for two minutes, and only its application can check the client (`src/team-actions.mjs:154`, read).

**Nothing to correct** (read). Open sessions, personal keys (`src/server.mjs:602-624`) and the connection of an agent keep no clients: each request asks again, also with the door of step 0. An open page keeps what was read until the person comes back to it. The browser stores only public files (`public/sw.js`). The copy from ClickUp is not started by anything. The fixed list of applications of the connector (`oiksys_permissions.py:12`) ignores what it does not know, so it closes instead of leaking. **Step 1 has to add the context to it.**

What was already read or downloaded cannot be taken back.

## The one place to ask

**`PermissionsStore.person()`, in `src/permissions.mjs:378`,** already gives the permissions of a person to everybody: the portal, the applications and the connector. **The correction: the list «Clientes» (`clientes · leer`) becomes the limit of every application by client.** An application may give less than the list, never more. It needs no new table, and one change takes the client away everywhere.

I tried it in five lines, outside the branch: tests 1 and 2 pass. Of 59 nearby tests, 22 stop passing. I did not study each one, and suppose that most give an application without the list, which is valid today. So it also needs:

- **A migration** that first writes in each list the clients that the person or the role already reaches. Without it, people lose access.
- **The contracts** `oiksys.permisos.v1` and `oiksys.bff-my-clients.v1`, changed in the same delivery.
- **One rule for what is not a client:** a Plane project without a client goes on as its application says.

With no more work, these ask there: the check and the list of each application, Citas, the menu, the notices, the personal keys and the connector. **These have to be changed to ask:** `my-clients.mjs:35` for Plane, the pages fed by Plane, the pass of `routes.mjs:134`, Webs (`webs-store.mjs:46`) and the new store of context, for reading and for writing.

«All but one» is still a list of the others. So a client registered later does not reach that person by itself, which is the safe side.

## The order

1. **The list as the limit,** with its migration and contracts. **Step 1 cannot do without it.**
2. **The context asks there,** in the portal and through the agent, without the 15 seconds. **Step 1 cannot do without it.** It says that both stop answering.
3. **Only the owner changes administrators.** Before the trial, as [the plan](plan.md#next) says. Step 1 can be tried without it while only the owner administers.
4. **The review after a restore.** Before the trial.
5. **Everything about Plane and Webs.** Before connecting Plane, not now.
6. **The agents of the company and the status summary.** With step 5.

## What I suppose

- The real Anuncios, CRM and Tableros are not in this repository. I suppose that they ask the portal on each request, as the contract says.
- Whoever is still in a project of Plane also sees it by entering Plane itself. OikSys cannot close that without changing Plane.
