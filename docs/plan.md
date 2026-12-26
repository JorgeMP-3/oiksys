# The plan

OikSys gives a company one sign-in for people, applications and agents. Each installation chooses its services, roles and menu. Prepare **a small portal pilot without client data**, finish the approved **Peticiones demo** and compare the product proposals. The owner decides separately on activation, priorities and a trial with real users.

[Decisions](#what-the-owner-decides) · [Pilot](#the-first-installation) · [Product](#what-to-build) · [Applications](#applications-and-integrations) · [Upkeep](#upkeep) · [Ideas and costs](#ideas-and-costs) · [Publication](#before-publication) · [Agents and stopping rules](#how-agents-carry-it-out)

## What the owner decides

| When | Decision | Recommendation |
|---|---|---|
| Now | Should OikSys follow each assignment from agreement to completion, even across shifts and programs? | Authorise a comparison on paper first. Choose a second company with shift handovers and obtain permission from both |
| Now | Should the paper trial take priority over compatible applications? | Pause new industry pages, archive migrations and kit expansion during the comparison. Deferring kit expansion and idea G would change the 7 November priority. The owner must approve that change |
| Before activation | Which reviewed revision goes into `main`, where the pilot runs, when to start it and who enters | Try the exact candidate. Use a dedicated host and three people in different roles for two weeks |
| Before delegating administration | Who can change administrators' permissions? | Reserve this to the owner. Until then, grant administration only to people trusted with every client |
| Before accepting outside applications | May their pages share the portal's address? | Require a separate origin for each outside application before admission |
| After the demonstrations | Which interface, whether to try Peticiones with real users and which [ideas](#ideas-and-costs) to fund | Decide each separately. Prioritise restore checks and human approval before using client data |
| After the comparison | Should we build the [first version](#test-the-product-proposal) for one recipient? | Proceed only if both companies benefit and existing software or a change of routine cannot do as well |
| After the comparison | Which applications to support, when to expand the kit and whether to offer maintenance | Favour needs shared by several companies. First see whether a company can set up and use the portal in a day and whether anyone wants paid help |
| Before publication | Who holds the copyright and when to open the repository | Confirm the rights, complete the [publication checks](#before-publication) and see another company install and maintain it first |

**In force.** On 7 November 2026 the owner set the main goal of enabling any developer to create and share compatible applications. That priority stands until the owner changes it. The product must work for different companies. The design is blue, with the OikSys logo and name at top left and the company beneath. Peticiones is approved **with invented data only**. Production stays off until the owner authorises activation. Changes to access also need approval. Agents stay off the production machine.

## The first installation

The [rehearsal](installation-rehearsal.md) covered installation with invented accounts, second factors, invitations, physical restore, update and rollback. It used a local inbox and a lab certificate. Administration cannot disable or unlink the owner. A host operator can [recover the original account](install.md) and resume an interrupted recovery ([PR 58](https://github.com/JorgeMP-3/oiksys/pull/58)). Real mail, public certificates and daily use remain to be demonstrated.

### Before activation

**Installer safeguards.** [PR 68](https://github.com/JorgeMP-3/oiksys/pull/68) checks cold copies at creation and restore, frees the destination after failed startup, resumes interrupted setup, limits password attempts by source address and switches mail settings and the password together. Unopened invitation and recovery links keep working after a service restart until used, replaced or expired.

The author tested the installer with temporary files and simulated interruptions, then backed up and upgraded a Docker lab with invented accounts. The [independent reviewer](https://github.com/JorgeMP-3/oiksys/pull/68#issuecomment-8080470583) checked address confirmation, three interrupted installations and 350 damaged archives. The review also found that Docker could group IPv6 clients under one address. The installer now publishes only IPv4.

Before activation, an operator who neither wrote nor reviewed these changes must demonstrate each correction on an installed lab server using the [guide](install.md), including opening invitation and recovery links after a restart. Record the evidence separately from automated test results. The reviewer assesses findings against [SECURITY.md](../SECURITY.md) and recommends any blockers. The owner decides which findings block activation. Resolve and retest those before requesting approval.

- Interrupt first setup and resume without losing state. Verify the owner's address before delivery. Interrupt a mail relay change and confirm that one complete configuration survives.
- Check that repeated sign-in failures are limited and visible to the operator, that replies do not disclose which accounts exist and that a stranger cannot lock out an account. Rehearse owner recovery and revocation for a departing user.
- Reject incomplete backups at creation and restore. Check interruption cleanup, retry a failed restore on an empty destination, and verify data, access and rollback from the previous release. Refresh the guide's illustrations when screens change.
- **Restore outgoing events with the complete cold archive.** Save the paused reader's cursor with it. If the reader advanced after backup, reconcile it with the restored registry before resuming. A newer cursor can silently skip events. The [supported restore](install.md#back-up-and-restore) preserves the PostgreSQL cluster identity and transaction numbers. The event checkpoint rejects a logical restore to a different cluster. Reapply access removals made after backup.

### Access decisions

The [permissions contract](contracts/oiksys-permisos-v1.md) lets the `admin` role edit its own template. An administrator can therefore grant themselves every client. Owner-only changes would require updating the contract, the portal and the checks for direct and role-based grants together.

A [full application's page](one-file-per-module.md) runs on the portal's origin and can act with the visitor's session. Manifest permissions limit its server. Until separate origins are available, restrict installation to code trusted as much as the portal. Review each release and verify that the proxy strips cookies and authorisation headers before forwarding requests to modules.

### Run the pilot

After approval, a human operator checks both public HTTPS addresses and delivers a real invitation. Leave optional services disconnected. Verify access as an owner, a restricted user and a guest, then verify removal. At two weeks, record which tasks people finished, what forced them outside the portal and whether to continue. Seek an independent external security review before using client data.

Before enabling optional features, check the [access rules](capability-authorization.md) for personal tokens, tools and Webs. **Anyone with a published Webs address can open it.** Client membership limits discovery in the portal. A session write checks the person at the start, so signing out in flight can still allow that write to finish. Keep private material out of public previews.

## What to build

### Test the product proposal

The product proposal of 25 December is outside the repository, at `~/oiksys/notes/product/2026-12-25/documento.html` on the development machine. It would keep an assignment open until everyone responsible has finished their part. Acknowledging a request, completing it and approving its result are different acts.

1. The owner names an observer and obtains permission. The observer follows ten consecutive assignments in each of two companies, including work that never changes. Record delays, missed handovers, calls and time spent. Keep company data out of development.
2. Repeat a handover in the existing system. Compare available software, including free alternatives, before building. For a week try a paper record of the agreement, responsible person, deadline and outcome. Count comparable work with and without the record, including reopened cases.
3. Stop if a change of routine or an existing program works as well. Proceed only if both companies finish more work on time without duplicate entry and save more time than recording costs. More acknowledgements alone prove nothing. Without comparable cases, leave the question open.
4. If approved, try a private assignment between two accounts, explicit acceptance and completion by the recipient, a mobile view for both people and an email link with access checks and delivery failure reporting. Use a test inbox. This first version would cover one recipient. Shift transfer and completion by several people would still need proving.

### Compare the screens

The portal and kit share one design, protected by [portal](../tests/previous-look.test.mjs) and [kit](../devkit/tests/previous-look.test.mjs) checks. The [working prototype in PR 22](https://github.com/JorgeMP-3/oiksys/pull/22) covers the frame, Inicio, Clientes and Menú. The owner can try it in the combined demonstration on `JorgeMP-3/proposal-all`. Compare its [navigation](interface-plan.md) and [technical options](interface-foundation.md) with the [product proposal](#test-the-product-proposal), which starts with Inicio, records, Administración and Mi perfil.

Try the agency and workshop on a computer and phone, in both themes and with different roles. Preserve old links, unread state, actions and access when moving a page. Distinguish an absent service from a temporary outage. The [stand-in page](../src/render-stand-in.mjs) can promise a quick return for a module that was never installed. Only build beyond the prototype after the owner chooses.

**Two choices wait for the interface decision.**

- An [invitation](contracts/oiksys-invitaciones-v1.md) can request a place in Plane. The portal only records the request. The inviter must grant access in Plane. Decide whether to show that manual step or integrate it.
- The [tool manifest](contracts/oiksys-modulo-v1.md) accepts `area` and `bloques`. The portal validates both but displays neither. Tools appear under Herramientas, and only the simulator shows blocks. Decide whether to group tools by area and show blocks in Inicio and client pages.

### Peticiones

**Use the existing demo work.** The example server in [PR 46](https://github.com/JorgeMP-3/oiksys/pull/46) passed review at `eaa8610`. Work on the two-agent exercise is on [`requests-agents`](https://github.com/JorgeMP-3/oiksys/tree/JorgeMP-3/requests-agents/deploy/example/requests-agents) and the guided screen on [`requests-screen`](https://github.com/JorgeMP-3/oiksys/tree/JorgeMP-3/requests-screen/deploy/example/requests). Verify the three together. The screen can simulate the agents. Label simulated steps.

Agents ask another area through OikSys, a person checks the sourced answer and others with access can find the current answer. Demonstrate a correction, loss of access and a request that tries to give an order. Another agent's message is **information only**. Restrict its tools so that the message cannot authorise an action. Agents communicate only through OikSys.

The pilot leaves Plane and the connector disconnected. For the existing [connection flow](contracts/oiksys-mcp-connect-v1.md), use a compatible Plane with the additional routes, then enable the portal and connector in that order. Verify sign-in, the destination shown at consent, per-client access, revocation and import permissions end to end. The [installation guide](install.md#install) explains why the older Plane sign-in page cannot show where access goes. That change also needs work outside this repository. Without Plane, design and test a separate connection path. A real trial needs this evidence, users and a separate yes from the owner.

## Applications and integrations

**The owner decides what comes from the archive.** The monthly plan still groups offers by car make and model. The product proposal would leave Recepción, Tableros and the old CRM in the archive, connect the company's existing sales system and keep the monthly plan in the installation that needs it. Preserve campaign notes and their access rules before retiring boards. Advertising would be optional. A shared autonomous agent would wait. Keep existing capabilities until the owner decides what to change.

The [examples](not-included.md) simulate services. For scale, the archive held 14 files for Incidencias, 44 for Recepción, 52 for Events, 69 for Agents, 152 for CRM and 1,027 for Anuncios. File counts do not estimate migration time. Check for an existing free solution before committing to a port. The [connector](../mcp/README.md) offers tools according to installed services and takes CRM providers and their rules from each installation. It assumes no particular industry. An installed tool bundle does not supply a full module's server or database.

| If selected | What still needs integration and proof |
|---|---|
| Plane | Its additional routes, real sign-in, the responses and errors used by Estudio, and the proxy for module requests |
| Events and the team directory | Verify event delivery through the proxy (authorised sender, POST only, 16 KiB limit, no cookie). Check access to ad notice settings and state (Jev) and Plane directory and removal operations |
| Incidencias | On the external module's own page, verify safe rendering of reports, session expiry and revoked access against the real service |
| Anuncios | In the external application, verify search links to clients, names without email addresses and a usable ad wall at 360 px |
| CRM or another sales service | Compare the frame's simulated CRM responses with each provider's live API and test the external application's access checks |
| Other services | Personal mail, WhatsApp, a gateway, full tool backends and independent agent identities each need a separate decision and tests |

Integrate Events before applications that depend on it. Give each selected application its own change and tests. The [manifest recipe](one-file-per-module.md) covers new names. The [validator](../devkit/modules/application.mjs) reserves built-ins including `crm`, `anuncios`, `issues`, `reception`, `agente` and `agentes`. Keep the existing entry or migrate the catalogue entry, routes and grants together. Preserve permission keys and identity audiences. Test that another module cannot claim them and that the link back to Inicio works if the shared bar fails. Before anybody turns on [the service that copies ClickUp into Plane](../mcp/plane_mcp/clickup_core/sync.py), review it: it chooses the destination by the name of the project, which whoever manages the project can change.

## Upkeep

**Good first tasks** are tightening error matchers and evaluating existing linters.

- **Keep the code in English.** [The language test](../tests/english.test.mjs) checks new code and records exceptions. Change the shared event envelope (`modulos/eventos/eventos/sobre.py`) together with its copies in Anuncios and CRM. Their tests require byte-for-byte equality. Keep Spanish screen copy in string files and preserve contract identifiers and applied migrations.
- **Retire obsolete settings.** [Configuration](../src/config.mjs) validates 18 binary switches and two modes that also accept `sombra`. The [renamed settings](../src/settings.mjs) use `OIKSYS_…`. This is the last release accepting their `NEXO_…` aliases. The new name wins when both are set. Use the startup warnings to migrate installations. Keep separate [opt-ins](contracts/oiksys-caja-v1.md) for tools, full modules and writes, including human confirmation for team actions. A directory enables nothing by itself.
- **Use client IDs consistently.** [Permissions](contracts/oiksys-permisos-v1.md) and the [registry](contracts/oiksys-client-registry-v1.md) accept Plane project UUIDs outside `clientes`. Current and former projects identify the same client. Unlinked UUIDs match themselves or a wildcard. Migrate stored grants, connector and callers to `cl_…`, resolve unmapped grants explicitly and compare access before and after. Version both contracts before rejecting UUIDs.
- **Strengthen tests.** Require error matchers in `throws` and `rejects`, starting with identity, consent and permissions. Investigate load-sensitive search, connection closure after 413, 415 or 429 and the sign-in timeout. Exercise an older server against an upgraded database. Consider automatic runs in local containers.
- **Simplify maintenance.** Split [server routes](../src/server.mjs) by area without changing responses. Choose existing JavaScript and Python linters and schedule broad formatting separately. Revisit the connector's single SQLite file only if more than one instance is needed. Keep the existing kit commands unless the owner chooses to maintain English aliases as well.

## Ideas and costs

Only the demo of A is approved. A piece is one independently reviewable task. **Estimates** exclude integration setup, external services, waiting and changes to other systems. They are not delivery dates.

| Idea and benefit | Estimated work and dependencies |
|---|---|
| A. [Peticiones](#peticiones) keeps a corrected answer available to authorised people | The three demo pieces already exist. A real trial could take another 6–8 pieces for storage, the page, five agent actions and permissions |
| B. Outside applications declare licence, source, erasure and recovery policy | One piece for optional fields. [Manifest v1](contracts/oiksys-modulo-v1.md) allows optional additions at any time. Required fields need a new version or a separate admission policy. Decide early to reduce migration work |
| C. A person approves the exact irreversible change outside the agent | Two pieces for connector and portal. The current [confirmation](../mcp/plane_mcp/confirm.py) can come from the agent. Bind approval to the arguments, use it once and invalidate it on change |
| D. Show when a backup was last restored successfully and block updates on backup failure | Two pieces for automation and Administración, plus off-host storage. Allow for storage costs |
| E. Show failed installation checks and remedies | One piece to expose operator diagnostics alongside the guide |
| F. Mi perfil shows connections and changes, with disconnect and [limited undo](../mcp/docs/tools.md) | One or two pieces after real integration. Undo covers eligible creations, edits and state changes within 30 days without intervening edits. Memberships, relations and subscriptions are excluded |
| G. Administrators inspect and install outside applications | If the owner changes the priority, defer until several companies need the same application. Roughly four pieces for page-only tools. Price isolation and server deployment separately |
| H. Applications make actions available to agents | Scope after G. Manifest declarations grant nothing. Register tools, enforce permissions and obtain consent for new areas |
| I. Limit what agents can do with outside text | Scope after C. The connector cannot tell what an external agent has read. Define which writes and sends always need approval. The demo's restrictions already apply |

Useful precedents include [single-use approvals](https://docs.digitalocean.com/products/managed-agents/action-gateway/how-to/configure-server-side-approval/), [a failed restore](https://about.gitlab.com/blog/postmortem-of-database-outage-of-january-31/), [backup before update](https://docs.cloudron.io/updates), [registered actions](https://developer.wordpress.org/news/2026/02/from-abilities-to-ai-agents-introducing-the-wordpress-mcp-adapter/) and [limits on trusting outside text](https://www.ncsc.gov.uk/blog-post/prompt-injection-is-not-sql-injection). Avoid a second [installation path](https://www.home-assistant.io/blog/2025/05/22/deprecating-core-and-supervised-installation-methods-and-32-bit-systems/), a [manually reviewed store](https://obsidian.md/blog/future-of-plugins/), another chat, a workflow editor or a service to run people's agents.

## Before publication

1. Confirm copyright holders for the product, kit, templates, shared UI and example. Keep the [licence split](../README.md#licence) in force. The shared UI remains AGPL even inside tools built from Apache-licensed templates. The suggestion to relicense it was never adopted.
2. Finish [packaging notices](../THIRD_PARTY_NOTICES.md). The connector already lists four helper projects including the Plane Python SDK. Its Python packages carry licence files. Include OikSys's own licence in the image and identify the source of `certifi`. Check the web bundles and built tools for UI, dependency and font notices. Verify the source download matches the running revision for team members and guests.
3. Every commit in the history reviewed on 25 December carried a personal author address. Earlier `AGENTS.md` named a company. Example data included real car makes, addresses outside reserved domains and an offer of uncertain origin. Consider a fresh repository with a single reviewed snapshot and project author address, keeping the old history private. Check the exact public history for secrets and personal data. Review issues, pull requests, branches and settings. Verify [private reporting](../SECURITY.md) works.
4. Ask the owner before publication. Copies cannot be recalled.

## How agents carry it out

**In force.** Follow [CONTRIBUTING.md](../CONTRIBUTING.md). Branch from `integration` and target it with one change per pull request. Change contracts and tests with behaviour. The author runs `pnpm test` on the final commit, reports the result, manual checks and gaps, and an independent reviewer runs it again. Tests run locally in containers. Queue full runs and browsers through `box turn`. A combined run can supplement these checks. Replacing them would require a change to the contribution rules. The owner alone authorises promotion to `main`.

### Proposed assignments

One coordinator sets the order, tracks decisions and integrates results. On the development machine, run `orca skills get orchestration` for the current commands. In Orca, start an author with `orca orchestration worker-start`, selecting the agent and a new worktree from `integration`. Give the worker the request, outcome, constraints and evidence required. Assign a separate branch and container. Keep the branch pushed. Check existing work before commissioning more.

**Before writing a migration**, ask the coordinator to reserve its number across open branches. Sequence changes to shared files. Start independent tasks together.

| Stage | Author → reviewer | Files to coordinate | Ends when |
|---|---|---|---|
| Pilot readiness | Codex → Claude | `deploy/server/`, `docs/install.md`, `src/server.mjs` | An independent operator verifies each fix on the installed release and the owner clears activation |
| Portal pilot | Human operator and participants | [Installation guide](install.md), separate installation settings | Three roles complete two weeks without client data and the owner decides whether to continue |
| Peticiones demo | Codex → Claude for the server, Claude → Codex for agents and screen | `deploy/example/requests/`, `deploy/example/requests-agents/`, workshop fixtures | Both examples show a corrected answer, access loss and a harmless attempted order |
| Product comparison | Owner's observer, coordinator summarises | Paper records outside the repository | Both companies compare results and the owner decides whether to build |
| Interface | Claude → Codex | `public/_frame/v1/`, `src/render-frame.mjs`, `devkit/ui/` | The owner chooses the prototype changes and each adopted page works across roles, themes and screen sizes |
| Approved integrations | Codex → Claude | `mcp/`, `src/server.mjs`, `devkit/modules/`, `docs/contracts/` | Users complete the selected task and permission and revocation tests pass |
| Selected ideas | Claude → Codex for B, UI and translation. Codex → Claude for server work | B in `docs/contracts/` and `devkit/`. C follows grant migration in `mcp/`. D follows `deploy/server/` changes | Each agreed behaviour is demonstrated and its checks pass |
| Maintenance | Claude → Codex for linters, Codex → Claude for route changes | `tests/`, `src/config.mjs`, `src/server.mjs`. Schedule broad formatting alone | Checks catch the intended errors and the same requests still get the same responses |
| Publication | Claude → Codex for notices, Codex → Claude for packaging | Licences, notices, `mcp/Dockerfile`, tool builds | The owner approves the checked history and someone outside can install and maintain the published version |

### Staffing and fleets

Prefer Claude Opus 5.6 for design and planning and Codex GPT-6.3 Astra for server work. Use high effort for mechanical changes and independent use checks, extra high for design and backend decisions. Plan for **four or five authors and two reviewers** when resources allow. Keep at most five results awaiting the coordinator.

Start a fleet of authors on one goal only when work splits cleanly by folder and an independent check can verify the combined result. For example, split a translation by folder and compare behaviour before and after. Otherwise use one author.

**Memory estimates on this machine.** Allow 0.2 GB per agent, 0.45 GB per open example portal, 0.5 GB per browser, 1.2 GB per installation and up to 3.5 GB per full run. Each part of the portal tests uses 0.5–1 GB. About six parts fit in a 6 GB container. Keep one example open per agent. Across the machine, `box turn` admits three heavy jobs at once, counting full runs and browsers together. Follow the live queue if capacity changes.

Of 32 first-parent merges between noon and 18:00 Madrid time on 25 December 2026, 15 pull requests were held on first review. From 14:00 to 18:04, weekly allowance usage rose by 11 percentage points for Claude and 22 for Codex. These observations support independent review and monitoring capacity. They do not predict the cost of the next round.

An operator who wrote none of the change tries the guide or the user journey and reports steps and evidence. A judge compares two finished alternatives only when no objective test can choose. Set criteria in advance and hide who made each alternative. Both roles end with that assignment.

Give an independent reviewer the original request and exact commit. Withhold the coordinator's opinion. The reviewer reports `READY` or `NOT READY` with evidence. The coordinator tries the result, merges only the reviewed commit into `integration`, and arranges a fresh demonstration after visible changes. While the owner is away, check progress hourly and prepare one summary. Keep the candidate for the owner fixed while other work continues.

### When to stop

| Signal | Response |
|---|---|
| Same failure twice or a third review needed | Reassess the task and approach. Rewrite or reassign it |
| An hour without a commit or message | Check progress. Resume from the pushed branch if work has stalled |
| Failing suite on `integration` | Pause merges, identify the cause and report pre-existing failures separately |
| Less than 3 GB free or little allowance left | Finish active tasks before opening more |
| An owner decision is needed | Leave a recommendation and continue independent work |
| The result no longer serves a need | Stop and preserve the branch |
