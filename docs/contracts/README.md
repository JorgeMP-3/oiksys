# Contracts

A contract says what one piece promises to another: the address, the fields, the errors and what happens when something fails. It lets a piece change inside without breaking the rest.

**Three rules.**

- Within a version (`v1`) things are only **added**. Whoever reads ignores the fields they do not know. Changing or removing one is a new version, and both live together until nobody uses the old one.
- The change of a contract and the change of the code go in the same pull request, with the test that keeps them together.
- If the code and a contract disagree, that is a bug: say it, do not adjust one in silence.

«In force» works without a switch, once its keys and services are configured. «Off» names the setting that turns it on in a real installation. The example company turns on what it shows.

## What identifies people and pieces

| Contract | What it promises | State |
|---|---|---|
| [`oiksys-identity-v1`](oiksys-identity-v1.md) | The signed pass of 15 seconds, what a module can ask about a person, and who is of the team | In force |
| [`oiksys-mcp-person-v1`](oiksys-mcp-person-v1.md) | What the connector can ask about a person | Off: `OIKSYS_BFF_MCP_PERSON` |
| [`oiksys-company-v1`](oiksys-company-v1.md) | The name, the logo, the word for a client and the menu of each role, as a company changes them by itself | In force |
| [`oiksys-invitaciones-v1`](oiksys-invitaciones-v1.md) | Invitations, the second factor, and the gateway to the accounts service | Needs that gateway: `OIKSYS_BFF_IAM_ORIGIN` |
| [`oiksys-lists-v1`](oiksys-lists-v1.md) | The clients and the people that whoever installs loads from two files | In force |
| [`oiksys-token-personal-v1`](oiksys-token-personal-v1.md) | A personal key, read-only, to try a tool with real data | Off: `OIKSYS_BFF_TOKEN_PERSONAL` |
| [`oiksys-directorio-v1`](oiksys-directorio-v1.md) | Who receives the mail of a module | In force |
| [`oiksys-work-notices-v1`](oiksys-work-notices-v1.md) | One link when somebody is waiting for a person | In force |

## What decides who may do what

| Contract | What it promises | State |
|---|---|---|
| [`oiksys-permisos-v1`](oiksys-permisos-v1.md) | Permissions by person, application, client and action, and how a service asks for them | In force |
| [`oiksys-permisos-herramientas-v1`](oiksys-permisos-herramientas-v1.md) | Permission to use each tool | In force |
| [`oiksys-access-v1`](oiksys-access-v1.md) | Which sections each role sees | In force |
| [`oiksys-client-registry-v1`](oiksys-client-registry-v1.md) | The identifier of each client and its link with Plane | In force |
| [`oiksys-config-v1`](oiksys-config-v1.md) | The settings each piece offers to Administración | In force |
| [`oiksys-team-v1`](oiksys-team-v1.md) | The service behind the Administración page | Its module is not here |

## What the pages and tools read

| Contract | What it promises | State |
|---|---|---|
| [`oiksys-bff-respuestas-v1`](oiksys-bff-respuestas-v1.md) | The common shape of the answers | In force |
| [`oiksys-bff-clientes-v1`](oiksys-bff-clientes-v1.md) | The clients whose ads a person can see | In force |
| [`oiksys-bff-my-clients-v1`](oiksys-bff-my-clients-v1.md) | Every client a person can see | In force |
| [`oiksys-context-v1`](oiksys-context-v1.md) | What the company knows of a client: reading, writing, confirming and deleting it, and what the agent of a person gets | In force |
| [`oiksys-proposed-texts-v1`](oiksys-proposed-texts-v1.md) | What an agent proposes to be known of a client, which its person keeps, corrects or throws away one by one | In force |
| [`oiksys-client-card-v1`](oiksys-client-card-v1.md) | What a client looks like, what it is and who to talk to there | In force: its routes, the page of a client and the agent of a person |
| [`oiksys-photos-v1`](oiksys-photos-v1.md) | The photo that each person puts, for the team | In force: its routes, and wherever the team is seen. Where each person puts theirs is still to be drawn |
| [`oiksys-agent-reads-v1`](oiksys-agent-reads-v1.md) | What each agent read, what it asked the applications for and what became of each change that it proposed: of which client and when. What is only of a person, for that person | In force |
| [`oiksys-requests-v1`](oiksys-requests-v1.md) | Asking another area something about a client, going back and forth about it, and approving the answer, which becomes one more text of the context | In force: its routes, its pages and the four tools of the agent of a person |
| [`oiksys-problems-v1`](oiksys-problems-v1.md) | Telling a problem to whoever administers, with a picture, and reading the answer | In force without Incidencias |
| [`oiksys-bff-my-permissions-v1`](oiksys-bff-my-permissions-v1.md) | What I may do | In force |
| [`oiksys-bff-my-pieces-v1`](oiksys-bff-my-pieces-v1.md) | My pieces of design work | Needs Plane |
| [`oiksys-bff-my-tools-v1`](oiksys-bff-my-tools-v1.md) | The tools I may open | In force |
| [`oiksys-bff-administrators-v1`](oiksys-bff-administrators-v1.md) | Whom to ask for access | In force |
| [`oiksys-bff-my-arrival-v1`](oiksys-bff-my-arrival-v1.md) | In somebody's first days: who invited them and who gave them each client | In force |
| [`oiksys-bff-my-team-v1`](oiksys-bff-my-team-v1.md) | Who is looking, and whom of the team they may know of, for a tool | In force |
| [`oiksys-bff-people-v1`](oiksys-bff-people-v1.md) | The name of a person that an application knows only by their identifier | In force |
| [`oiksys-capacidades-v1`](oiksys-capacidades-v1.md) | The catalogue of what can be read or done | Off: `OIKSYS_BFF_CAPACIDADES` |
| [`oiksys-busqueda-v1`](oiksys-busqueda-v1.md) | The search | On; `OIKSYS_BFF_BUSCADOR=0` turns it off |
| [`oiksys-views-v1`](oiksys-views-v1.md) | The view each person arranges for themselves | On with Plane; `OIKSYS_BFF_VIEWS=0` turns it off |
| [`nexo-webs-v2`](nexo-webs-v2.md) | Retired previews, uploads and decisions | 410 on former installations. [v1](nexo-webs-v1.md) retained for rollback |
| [`oiksys-jev-lectura-v1`](oiksys-jev-lectura-v1.md) | The settings of the automatic reading of ads | Whoever produces it is not here |

## How interfaces and tools are built

| Contract | What it promises | State |
|---|---|---|
| [`oiksys-frame-v1`](oiksys-frame-v1.md) | What a module or a tool loads to be a page of the portal: look, components, menu and addresses | In force |
| [`oiksys-work-v1`](oiksys-work-v1.md) | What the frame, Inicio, Clientes and Aplicaciones receive, and what their buttons ask for | In force |
| [`oiksys-unsent-v1`](oiksys-unsent-v1.md) | What a person has written in Inicio over something that waits for them, and has not sent, is there when they come back | Built |
| [`oiksys-shell-v1`](oiksys-shell-v1.md) | The menu and the look that the pages of tools and modules load | In force |
| [`oiksys-modulo-v1`](oiksys-modulo-v1.md) | The file that describes a tool or application | In force |
| [`oiksys-caja-v1`](oiksys-caja-v1.md) | The box where a tool runs | Off: `OIKSYS_BFF_HERRAMIENTAS` |
| [`oiksys-private-pages-v1`](oiksys-private-pages-v1.md) | A connected agent finds existing pages and prepares a private preview for its author as Vera or Leo, optionally with their own clients | Off by default. `open-drafts`, per-connection consent and a separate `open-draft-clients` |
| [`oiksys-handed-in-v1`](oiksys-handed-in-v1.md) | How a tool goes from its repository to the portal: looking, trying it, publishing it, returning it, withdrawing it, and connecting GitHub | Off by default. `oiksys tools` for invented data only, and `oiksys tools-off` |
| [`oiksys-way-out-v1`](oiksys-way-out-v1.md) | Accepted outside programs, personal keys and company reads | Built |
| [`oiksys-mail-v1`](oiksys-mail-v1.md) | A person connects their mailbox. Their agent reads what somebody wrote to them, and prepares answers and new letters that they send | With an invented mail server. Not installed yet |
| [`oiksys-outside-mcp-v1`](oiksys-outside-mcp-v1.md) | An agent reads and writes in a program that has an MCP of its own, with the account and the yes of its person | Being built |
| [`oiksys-telegram-v1`](oiksys-telegram-v1.md) | A person links their Telegram, has their notices there, and sends a message to a colleague with their yes, from a bot of the company | Being built |
| [`oiksys-adverts-v1`](oiksys-adverts-v1.md) | A company reader, the accounts tied to clients and the nightly figures and pictures | Invented Meta only |
| [`oiksys-plane-tasks-v1`](oiksys-plane-tasks-v1.md) | The tasks of a person in Plane: seeing, finishing and handing over | Seeing: built and reviewed. Finishing and handing over: built, not reviewed |

## Agents and events

| Contract | What it promises | State |
|---|---|---|
| [`oiksys-mcp-connect-v1`](oiksys-mcp-connect-v1.md) | How a person connects their agent | Off: `OIKSYS_MCP_CONNECT` |
| [`oiksys-app-reads-v1`](oiksys-app-reads-v1.md) | An agent reads installed applications for its person | Off until allowed per connection and declaration |
| [`oiksys-agent-search-v1`](oiksys-agent-search-v1.md) | An agent finds what its person finds with the search | Off until allowed per connection |
| [`oiksys-agent-guides-v1`](oiksys-agent-guides-v1.md) | An agent says how and where its person does something in OikSys, from the guides that they have in Ayuda | In force with a connected agent, with nothing to allow |
| [`oiksys-agent-activity-v1`](oiksys-agent-activity-v1.md) | Work visible on the company's pages, by day and optionally by client | Administration and separate consent per connection |
| [`oiksys-agent-home-v1`](oiksys-agent-home-v1.md) | An agent reads what its person has in Inicio, and what became of what it prepared | Off until allowed per connection |
| [`oiksys-left-waiting-v1`](oiksys-left-waiting-v1.md) | An agent leaves in the Inicio of its person what it read in their mail or in a channel and waits for their answer | Off until allowed per connection |
| [`oiksys-proposal-card-v1`](oiksys-proposal-card-v1.md) | The retained words of a change, only for the person whose agent proposed it | In force |
| [`oiksys-proposals-v1`](oiksys-proposals-v1.md) | An agent prepares a change in any program that declares it, and one yes of its person does all of it | Off until allowed per connection and change. Copying a piece, finishing tasks, handing them over and changing their day in Tareas, and moving an appointment in Citas |
| [`oiksys-agent-connections-v1`](oiksys-agent-connections-v1.md) | Which agents are connected, and how they are cut off | Off: `OIKSYS_AGENTS_ORIGIN` |
| [`oiksys-agents-v2`](oiksys-agents-v2.md) | An agent with an identity of its own | Off: `PLANE_MCP_AGENTS_V2_ENABLED` |
| [`nexo-oauth-v2`](../../mcp/docs/contracts/nexo-oauth-v2.md) | The portal's sign-in through the connector | In force. [v1](../../mcp/docs/contracts/nexo-oauth-v1.md) retained for older installations |
| [`nexo-issues-oauth-v1`](../../mcp/docs/contracts/nexo-issues-oauth-v1.md) | The same, for Incidencias | Its module is not here |
| [nexo-sections-v2](../../mcp/docs/contracts/nexo-sections-v2.md) | What the portal reads through the connector | Needs Plane. [v1](../../mcp/docs/contracts/nexo-sections-v1.md) retained for older installations |
| [`oiksys-bff-event-outbox-v1`](oiksys-bff-event-outbox-v1.md) | The events the portal has still to deliver | Off: `OIKSYS_BFF_EVENTOS_SALIDA` |

The whole interface of the portal's server, operation by operation, is in [`openapi/bff.v1.json`](../../openapi/bff.v1.json).
