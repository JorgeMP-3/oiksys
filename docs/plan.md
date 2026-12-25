# The plan

This plan uses `integration` at `cd228ca` on 25 December 2026 as its baseline. It sets out the work in priority order, the choices still open to the owner and a proposed way to divide the work among agents.

**In short**

- **The goal stays the same.** Any company can install its own OikSys. People and their agents work under the same permissions, and anyone can build an application for it.
- **The next step is a small pilot without client data.** An operator installed the portal from the guide with invented accounts. Let the first users set the priorities for applications. Production stays off until the owner approves activation.
- **The owner has approved the Peticiones demo with invented data.** A real trial needs a separate decision. The pilot alone does not connect agents.

[Where it stands](#where-it-stands) · [What is missing](#what-is-missing-in-order) · [The next round](#the-next-round) · [What could be added](#what-could-be-added) · [How agents carry it out](#how-agents-carry-it-out) · [What the owner decides](#what-the-owner-decides)

## Where it stands

What is on the left was tried with invented data. Nobody has done what is on the right.

| It can be done | It has not been done |
|---|---|
| Use the blue interface on a computer and a phone | Retire the earlier design everywhere. With Plane enabled and both frame switches off, the [earlier pages still open](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/docs/architecture.md#the-interface) |
| Run one example with a simulated Plane and another without Plane, each with its own roles and menu | Connect the portal and connector to a compatible, live Plane |
| Install accounts, second factor and invitations, restore a physical backup on another server, update and roll back | Send an invitation through a real mail service or obtain a public certificate |
| Add an application from one manifest, and publish, update and withdraw a tool with one command | Do it with an application made by somebody from outside |

**Evidence from the [review of PR 43](https://github.com/JorgeMP-3/oiksys/pull/43#issuecomment-8072134969).** The portal configuration and capability checks passed on the reviewed branch (`8d72cf2`, 59 checks) and combined with `cd228ca` (61 checks). On that combined tree the connector had **1,785 passed, 0 failed and 30 skipped**. Of the 27 skips tied to integration dependencies, 13 need the Plane HTTP test setup, four also need MinIO, nine need special fixtures and one needs the Plane overlay source. The other three are widget checks run separately in Node. These were targeted checks.

## What is missing, in order

Start with stage 1. Stages 2 and 3 can advance alongside it where files and test capacity allow. Schedule shared files [in sequence](#the-next-round).

| Stage | It ends when |
|---|---|
| [1. The first real installation](#1-the-first-real-installation) | Three people with different roles have worked in it for two weeks |
| [2. The interface](#2-the-interface) | Each of its pages is as the owner approved it, on a computer and on a phone |
| [3. What is left over](#3-what-is-left-over) | A person who arrives today does not need to know the past to understand the code |
| [4. The applications](#4-the-applications) | The first company does in OikSys the work it asked for |
| [5. Open the repository](#5-open-the-repository) | Anybody can read it, install it and improve it |

### 1. The first real installation

1. **Choose the host and the people.** The owner decides where the pilot runs and who may enter. Only the owner can approve activation or a change in access. Agents stay off the production machine.
2. **Check security before activation.** Use a separate rehearsal installation and the requirements in [SECURITY.md](../SECURITY.md). Resolve and retest blocking findings before requesting activation. Seek an independent external review before introducing client data.
3. **Start with the portal.** Once authorised, a human operator follows [the installation guide](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/docs/install.md), checks the public certificate and sends a real invitation. The installer leaves Plane and the connector disconnected. Three people with different roles can try the portal for two weeks without client data.
4. **Prove the agent connection separately.** The current [connector](../mcp/README.md) needs a compatible Plane with additional routes. Enable the connection settings in Plane, then the portal, then the connector as the [connection contract](contracts/oiksys-mcp-connect-v1.md) specifies. Verify sign-in, consent and permissions end to end. Without Plane, design and test a separate connection path before a real Peticiones trial.
5. **Preserve event delivery after a restore.** Readers track PostgreSQL transaction numbers. After a logical restore from `pg_dump` on a new server, new events can fall behind the saved positions and go unseen. Fix and test this before relying on a logical restore. The installer's physical backup preserves the transaction history.
6. **Before using client data**, I recommend requiring independent confirmation for irreversible actions and checking that backups restore successfully. The owner decides on [C and D](#what-could-be-added).

### 2. The interface

The [interface plan](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/docs/interface-plan.md), [research](interface-research.md) and [technical comparison](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/docs/interface-foundation.md) propose six main entries plus Todo in place of 22, one list in Inicio for each person and one page per client where applications contribute their information.

The owner chose the blue design, with the OikSys logo and name at top left and the company beneath. Finish removing the earlier design and merge regression checks that catch its return ([PR 37](https://github.com/JorgeMP-3/oiksys/pull/37), pending at this baseline). Show the owner the proposed navigation, Inicio and Clientes with invented data before building the rest page by page.

### 3. What is left over

1. **The code in English.** Names of functions, files and folders in `src/`, `modulos/` and `deploy/`, and the descriptions of `openapi/`. Texts of the screen that are still inside the logic go to their text files.
2. **Contracts that only say what is promised.** Most are done. The longest one, `oiksys-frame-v1`, still tells its history.
3. **Fewer switches.** `src/config.mjs` names 61 distinct `NEXO_…` and `OIKSYS_…` settings, including 20 binary switches and two modes that also accept `sombra` (shadow). Remove obsolete rollout switches after each transition. Keep the [tool contract](contracts/oiksys-caja-v1.md) opt-ins. A directory alone enables nothing. Tools require `OIKSYS_BFF_HERRAMIENTAS=1` and a directory. Full modules also need `OIKSYS_BFF_HERRAMIENTAS_B2=1`. Team actions that write need `OIKSYS_BFF_ACCIONES_EQUIPO=1` and the person's confirmation.
4. **Move client permissions towards `cl_…`.** The [permissions](contracts/oiksys-permisos-v1.md) and [client registry](contracts/oiksys-client-registry-v1.md) contracts still accept Plane project UUIDs in grants and requests outside `clientes`. Current and former projects map to the same client. Unlinked UUIDs match only themselves in a list, but a wildcard can cover them. Preserve these rules while migrating stored grants, the connector and other callers. Resolve unmapped grants explicitly, test access before and after, and version both contracts before rejecting UUIDs.
5. **Use language that fits any company.** Some texts still say «concesionario», and the monthly plan assumes brands and models. Move industry-specific wording and features to an installation or a module.

### 4. The applications

Bring each application from the archive as a separate task with its own tests. The first users set priorities, subject to dependencies such as Events.

**Before converting a built-in**, check its name, route and title. The [one-manifest example](one-file-per-module.md) works for a new application, but the [validator](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/devkit/modules/application.mjs) rejects reserved names such as `crm`, `anuncios`, `issues`, `reception`, `agente` and `agentes`. First integrate the service behind its existing built-in entry or migrate the catalogue entry, routes and grants together. Test that permission keys and identity audiences still reach the same application and that an unrelated module cannot claim them.

| Application | What it does | Size there | Before bringing it |
|---|---|---:|---|
| Events | Carries notices between modules | 52 files | Needed by the others |
| Agents | Agents with an identity of their own | 69 | See [the ideas](#what-could-be-added) |
| Reception | Work that comes in | 44 | |
| Incidencias | Faults and requests, over GitHub | 14 | Its page is already here |
| CRM | Contacts, appointments and sales | 152 | Decide if a free CRM does it |
| Anuncios | Advertising of each client | 1,027 | Belongs to agencies |

### 5. Open the repository

Prepare the following in order. Publication needs the owner's explicit approval because copies cannot be recalled.

1. **Write who holds the copyright** next to each licence: `LICENSE`, `devkit/LICENSE`, `devkit/base/LICENSE`, `devkit/ui/LICENSE` and `example/LICENSE`. The owner decides whose name.
2. **Finish licensing and packaging.** [Third-party notices](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/THIRD_PARTY_NOTICES.md) already count four projects behind the connector helpers, including the Plane Python SDK in the [linked notice](../mcp/THIRD_PARTY_NOTICES.md).
   - Resolve GSAP before publication by replacing it or confirming its terms.
   - The reviewed image contained Python package licence or COPYING files. Add OikSys's missing `/service/LICENSE` and document where to get the source of `certifi`.
   - Check the connector web bundle and built tools separately. Include notices for the components each ships, including React, Radix UI, `clsx`, `tailwind-merge`, Lucide and `devkit/ui/`.
3. **A clean history.** Every commit carries a personal email address as author, and earlier versions of the test data had real makes of cars, addresses under domains that are not reserved for examples, and an offer whose figures have no known origin. The simplest way is a new repository that begins with one commit of the final state, with an address of the project as its author, and this one kept private as the archive.
4. **Review the repository settings, pull requests and branch names.** Verify that private vulnerability reporting works as [SECURITY.md](../SECURITY.md) describes and enable it if necessary. Its current status is unconfirmed.
5. **Look for secrets once more** in the exact history that is going to be published, and open it.

### Upkeep

None is urgent. The first two are good first tasks.

| Task | Why |
|---|---|
| An automatic check of style and common mistakes (a linter), for JavaScript and Python | There is none. Free software does it: choose it, do not write it |
| Tighten 129 of 371 portal `throws` and `rejects` assertions across 195 test files | 123 have no error matcher and six supply only message text. An unrelated error can pass. Start with identity, permissions and consent |
| Split `src/server.mjs` by area without changing its responses | The file has 1,814 lines and handles most routes |
| Consider automating local test runs on each change | Keep tests in local containers. Queue full runs and browsers with `box turn` |
| A test of the search that depends on the speed of the machine | It meets the limit of one second of the search itself when three whole runs coincide |
| The connector keeps its state in one file, so two copies cannot run at a time | It matters only if one is not enough |
| Review the service that copies ClickUp into Plane, `mcp/plane_mcp/clickup_core/sync.py`, before anybody turns it on | It chooses the destination by the name of the project, which whoever manages the project can change. Nothing starts it today |

## The next round

**Proposed order.** Branch from `integration` under the [current contribution rules](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/CONTRIBUTING.md). The owner decides separately what reaches `main`. The approved demo can proceed independently of that decision.

| Piece | Writes → reviews | Where | Waits for |
|---|---|---|---|
| **Security review and fixes** | Codex → Claude | Rehearsal installation, then the files named in each finding | Scope each fix first. Give it priority and pause any work on the same files |
| **Portal pilot** | Codex prepares → Claude reviews. A human installs and the participants try it | Rehearsal using `docs/install.md`, fixes in `deploy/server/` | Security check and fixes, owner approval of host, activation and access. No agents on the production machine |
| **Peticiones demo (approved)** | Server and permissions by Codex → Claude. Agent exercise and screen by Claude → Codex | Isolated demo with invented data | The screen follows the agent exercise and PR 37. Coordinate shared frame files with Inicio |
| **Connection for a real agent trial** | Codex → Claude | `mcp/`, portal and integration setup | Compatible Plane or a separate path without it. Prove the connection before trying A with real users |
| **Inicio** | Claude → Codex | `public/_frame/v1/`, `src/render-frame.mjs` | PR 37, the owner's approval of the interface proposal and any overlapping demo work |
| **Retire obsolete switches, then migrate client permissions** | Codex → Claude | `src/config.mjs`, `src/server.mjs`, grants, contracts and `mcp/` | Check PR 37 first. Sequence the connector work after the connection changes |
| **Events that survive a restore** | Codex → Claude | Outgoing events and a database migration | Reserve the migration number and check for overlap with security fixes |
| **Ideas the owner selects** | C and D by Codex → Claude. B by Claude → Codex | C in `mcp/` and portal. D in `deploy/server/` and Administración. B in `docs/contracts/` and `devkit/` | Approval for each. Schedule C after the permissions work in `mcp/` and D after pilot changes to `deploy/server/` |
| **A linter** | Claude → Codex | Every file, so it goes alone, at the end | The others |

Plan for four or five authors and two reviewers, subject to [capacity](#how-many-at-once). Estimate the schedule once the security findings and integration work are scoped. The pilot alone needs two weeks of use. [Account usage](#what-a-day-costs) measures one afternoon.

## What could be added

**Approved on 25 December (owner decision `requests-demo`).** Build the Peticiones demonstration with invented data. Even in the demo, agents communicate only through OikSys. A message from another agent is information and can never authorise an action. Limit the tools available and demonstrate that an order inside a request has no effect. Label any simulation. This safeguard applies immediately, independently of idea I.

**Still proposed.** A real trial of A needs the owner's separate approval. B through I are options for the owner.

A **piece** is a task for one author and one reviewer. The costs below are planning estimates for the stated scope. They exclude waiting for decisions, integration setup and changes to other systems.

| Idea | What a person gains | Cost | When |
|---|---|---|---|
| **A. Peticiones** | Ask another area for help through OikSys, approve a sourced answer and let others with access find it later | Approved demo, 3 pieces. Trial, an estimated 6–8 for storage, the page, five agent actions and access controls | Build the demo now. Trial only after separate approval, pilot users and a tested agent connection |
| **B. Rules for outside applications** | Know an application's licence, source, erasure process and recovery period | 1 piece to propose optional fields. Mandatory rules and migrations need separate estimates | Decide before many applications need updating. [Manifest v1](contracts/oiksys-modulo-v1.md) permits optional additions now or later. Making fields mandatory requires a new version even today. A separate admission policy can require the information without changing v1 |
| **C. Independent confirmation** | For an irreversible connector call, the person sees the exact change in the portal and accepts or refuses. The agent cannot approve it | 2 pieces for irreversible calls | Recommended before agents work with real data |
| **D. Backups that prove they can be restored** | Administración says «last copy today, restored and checked on Sunday», and an update does not start if its copy fails | 2 pieces, and storage outside the server, which costs money | Before the data of clients go in |
| **E. A page that says what is wrong** | «Mail does not go out», with what to do. On the first day it is the installation guide | 1 piece | With the first installation |
| **F. My agents** | See connections and changes, disconnect an agent and undo [eligible creations, edits and state changes](../mcp/docs/tools.md) within 30 days if nobody has edited them since. Memberships, relations and subscriptions have no undo | 1–2 pieces for a view over existing operations | After testing the connector with a compatible Plane |
| **G. Install an application made elsewhere** | An administrator pastes an address, sees who answers for the application, what it reads and whether it passed the checks, and installs it | 4 pieces for those that are only a page. Those with a server, more | When the repository is open |
| **H. Agent actions from applications** | Let a person use an application's registered actions within their permissions and consent | Estimate after defining registration and consent. Manifest declarations alone register nothing | After G. Register the tools in the connector and obtain [consent](contracts/oiksys-mcp-connect-v1.md) for new areas before enabling them |
| **I. Safeguards for outside text** | Limit what an agent can do with untrusted messages and require independent approval for sensitive actions | Scope first. The connector cannot tell what an external agent has read. Covering reversible writes and sends would extend C | After C, define which calls always require approval and where to enforce it. A's demo already requires restricted tools |

**Recommendation.** Use the approved demo to decide on a real trial. Set B's policy early to reduce later migration work. Prioritise C before irreversible agent actions with real data and D before storing client data.

**What supports it**

- **C.** The connector already asks for a confirmation, but the agent can give it: the code says that it «does not prove that the person has seen it» (`mcp/plane_mcp/confirm.py`). In April 2026 an agent [deleted a production database](https://blog.railway.com/p/your-ai-wants-to-nuke-your-database) with a key it found. DigitalOcean [ties each approval to the exact arguments and uses it once](https://docs.digitalocean.com/products/managed-agents/action-gateway/how-to/configure-server-side-approval/), and says that the agent should not approve its own action.
- **D.** GitLab lost data in 2017 because its copies [had failed in silence and nobody was responsible for testing them](https://about.gitlab.com/blog/postmortem-of-database-outage-of-january-31/). Cloudron [does not update if the copy fails](https://docs.cloudron.io/updates). There is free software for the copies; ours would be the restore test and the line in Administración.
- **G.** Cloudron installs from [a file with the versions at a public address](https://docs.cloudron.io/packaging/versions). Obsidian reviewed by hand [until it could not keep pace](https://obsidian.md/blog/future-of-plugins/), and now checks every version automatically.
- **H.** WordPress [does the same](https://developer.wordpress.org/news/2026/02/from-abilities-to-ai-agents-introducing-the-wordpress-mcp-adapter/): only what is marked as public reaches agents.
- **I.** The British cybersecurity centre says that hidden orders [may never be completely prevented](https://www.ncsc.gov.uk/blog-post/prompt-injection-is-not-sql-injection) inside the model. Enforce limits in the tools and the service that receives a call.

**What I would not add**

- **A second way to install.** Home Assistant [dropped two](https://www.home-assistant.io/blog/2025/05/22/deprecating-core-and-supervised-installation-methods-and-32-bit-systems/) because they gave more problems, and harder ones. PostHog [did the same](https://posthog.com/blog/sunsetting-helm-support-posthog) with one that 3.5% of its users had.
- **A shop reviewed by hand,** for what happened to Obsidian.
- **A chat, a workflow editor or a way to run agents of our own.** Each person brings their agent, and free programs already do the rest.

## How agents carry it out

**In force.** [CONTRIBUTING.md](https://github.com/JorgeMP-3/oiksys/blob/cd228cac12b641f1cfc0efc2f93f649e550ed774/CONTRIBUTING.md) requires branches and pull requests against `integration`, a full `pnpm test` on the author's last commit and a repeat by an independent reviewer. The owner decides what reaches `main`. The local `tests` rule requires local containers and excludes GitHub-hosted tests. Full runs and browsers take turns through `box turn`.

**Evidence from 25 December.**

- **Using the installer exposed faults that checks missed.** An operator working from the guide found four, including incomplete sign-out and a way to get locked out.
- **Independent review caught problems early.** Reviewers held back 15 distinct pull requests on first review among those later joined.
- **Shared files delayed integration.** There were 32 first-parent merges into `integration` between 12:00 and 18:00 Madrid time. Two changes touched the same document, and several depended on one large change.

**Proposed operating plan.** The roles, staffing, review limits, sequence and stop rules below are recommendations. Current contribution and local testing rules continue to apply.

### Who does what

| Role | What it does | How long it lives |
|---|---|---|
| **Coordinator** | Chooses the order, writes the task, joins what is reviewed, uses it before delivering it and asks the owner. It does not write the code. The state lives in the tracker and on GitHub, so another one can go on if it falls | Permanent, one for the whole area |
| **Author** | One result, in its own folder, branch and container. It decides how | Opens for the task, closes when it is joined |
| **Reviewer** | Another program than the author's, because they miss different things. It gets the request and the change, not the opinion of the coordinator. It runs it and looks for what breaks | One change, two rounds at most |
| **Operator** | Independently rehearses installation and security checks on a test system or tries the demonstration as an owner, employee and guest. A human handles production | One run |
| **Judge** | Only to choose between two **finished** alternatives that no test can score. It does not know who made each one, and the criteria are written first. It never approves changes or decides whether to go on | One choice |

Assign operators and judges only when needed. On 25 December the team used three operators and no judge.

### Which agent

| Work | Agent and effort | Reviewed by |
|---|---|---|
| Interface, what a person reads, planning | Claude Opus 5.6, extra high | Codex |
| Server, permissions, database, connector, installation | Codex GPT-6.3 Astra, extra high | Claude |
| Translating, moving and cleaning, when a program can show that nothing else changed | Claude Opus 5.6, high | Codex |
| Trying the result as a user or checking a rehearsal installation | The program that did not write it, high | The operator reports steps and evidence to the coordinator |

### How many at once

Use the lowest of three limits.

1. **Files.** Sequence changes to shared files, including `src/server.mjs`. Give several authors one goal only when the work splits by folder and there is an independent way to check it, such as a program comparing both versions of a translation.
2. **Memory.** On 25 December, estimates were 0.2 GB per agent, 0.45 GB per open example portal, 0.5 GB per browser, 1.2 GB per installation and up to 3.5 GB per full test run. With six runs and nine open portals, containers reached 22 GB of 26 and the machine stopped responding for three minutes. The shared container limit is now 17.4 GB. The queue allows two heavy jobs at a time on this machine. Keep at most one portal open per agent.
3. **Attention.** Five results open at a time is as much as the coordinator can check by using them.

Plan for **four or five authors and two reviewers** when all three limits allow it. Reduce the team when files overlap, memory runs low or results are waiting for review.

### What a day costs

From 14:00 to 18:04 Madrid time on 25 December, the recorded share of weekly allowance used rose by **+11 percentage points for Claude** and **+22 for Codex**. This sample cannot predict the cost of a full day or how many five-hour windows a week will buy.

### The way of a change

1. The coordinator states the owner's request, the result, context and limits.
2. The author follows the current test and pull request rules above and reports manual checks and gaps.
3. The independent reviewer reruns the tests and answers `READY` or `NOT READY` for the exact commit, with evidence of any defect.
4. The coordinator tries the result and merges only the reviewed commit into `integration`, keeping each change separately reversible.
5. After each join that changes what is seen, an operator walks the whole demonstration.
6. The owner tries the demonstration and decides which changes can go into `main`.

Keep the candidate for the owner's decision on a separate branch so that `integration` can advance.

**Possible rule change, pending adoption.** Authors could run focused checks and the coordinator could run the full suite on combined changes. Replacing either required full run would first need an agreed change to `CONTRIBUTING.md`. All runs would still use local containers.

### When to stop

| Sign | What is done |
|---|---|
| A change needs a third review | Stop and reassess the task. Rewrite it or assign it to another agent |
| The same failure twice | Change the task, the way or the agent. Repeating fails the same way |
| An hour without a commit or a message | Look at what it is doing. If it goes round in circles, start again from what is pushed |
| It needs something only the owner decides | Leave the question with a recommendation, and go on with another piece |
| `pnpm test` fails on `integration` | Nothing else is joined until it passes |
| Less than 3 GB of free memory or little allowance left | Finish active tasks before starting more agents |
| What it makes is no longer useful | Stop it and keep its branch |

**While the owner is away,** the coordinator leaves itself a warning every hour, so that a silent failure is noticed. The owner gets one summary on coming back, not a stream of news.

## What the owner decides

The owner approved the invented-data Peticiones demo (`requests-demo`), the blue design (`one-design`) and the OikSys logo and name at top left with the company beneath (`portal-design`) on 25 December. Production stays off until authorised. The owner controls access, and agents stay off the production machine (`production-start`, `production-approval`, `production-docker-agents`).

| Open decision | Recommendation | What waits for it |
|---|---|---|
| Which reviewed revision goes into `main` | Try the demonstration and approve a fixed revision | Promotion to `main`. Work on `integration` can continue |
| Where to run the pilot, when to activate it and who may enter | Use a dedicated host after the security check. Start with three people in different roles and no client data for two weeks | Stage 1 and priorities for stage 4 |
| Whether to start a real Peticiones trial | Decide after trying the demo and verifying the connection for agents | Real use of A |
| Which of [B through I](#what-could-be-added) to build | Prioritise B, C and D | Each selected idea |
| Whether to adopt the proposed navigation, Inicio and Clientes | Try the proposed pages on a computer and phone in both examples | Stage 2 after the prototype |
| Whose name goes next to the licences | One name, person or company, for every part | Stage 5 |
| When the repository is opened | When the first installation has held real work for a month | The last point of stage 5 |
| Whether the commands of the kit have English names too (`create` besides `crear`) | No. Whoever types them reads Spanish, and it would be a second set of names to keep | Nothing |
