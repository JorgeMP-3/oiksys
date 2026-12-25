# The plan

What OikSys lacks and in what order it is done, what could be added, and how agents carry it out. Written on 2026-12-25 for the owner, who chooses, and for whoever takes the next piece of work.

**In short**

- **The goal does not change:** any company installs its own OikSys, its people and their agents work in it under the same permissions, and anybody can build an application for it.
- **What it lacks most is being used.** Nobody has run it with real accounts. So the order is: take out what is left over, stop asking for things only one kind of company has, install it for real, and only then add applications.
- **Agents do it in small pieces.** One writes, another program reviews, and somebody uses the result before it is delivered. There are no permanent operators or judges.

[What is missing](#what-is-missing-in-order) · [What could be added](#what-could-be-added) · [How agents carry it out](#how-agents-carry-it-out) · [What the owner decides](#what-the-owner-decides)

## What is missing, in order

Each stage ends in something a person can do. Inside a stage, the pieces can go at the same time when they touch different files.

| Stage | When it ends, somebody can | State |
|---|---|---|
| [1. One product, without leftovers](#1-one-product-without-leftovers) | Open the repository and find one way of doing each thing, in English | S1 |
| [2. Any company](#2-any-company) | Use OikSys in a company without Plane, with its own roles | S2 |
| [3. Installed, with real accounts](#3-installed-with-real-accounts) | Put it on a server from one page of documentation, and trust it with work | S3 |
| [4. The interface](#4-the-interface) | Work comfortably in it on a computer and on a phone | S4 |
| [5. An application, one file](#5-an-application-one-file) | Add an application, or publish a tool, without touching the program | Not started |
| [6. The applications](#6-the-applications) | Do in OikSys more of the daily work | Not started |
| [7. Open the repository](#7-open-the-repository) | Read, install and improve it from anywhere | Not started |

**Why this order.** What is going to be removed is not worth correcting or translating. What only one kind of company has cannot be required by an installation. And until somebody works in it for real, the order of stages 5 and 6 is a guess: the first week of real use will change it, and should. Stage 4 has its own files and goes at the same time as the rest.

### 1. One product, without leftovers

1. **One interface and one design.** The previous interface goes, once it is checked that the new one covers it, and with it the earlier design: the octopus and the yellows and oranges. OikSys has one design, the blue one. A test fails if the other comes back in the portal, the kit, the example or the connector. `public/_shell/v1` stays, in blue, while tools and modules load it.
2. **One build and one name.** `dist/nexo` goes. Settings called `NEXO_…` are read as `OIKSYS_…`; the old name works for one version.
3. **Nothing retired.** Grapheus, Analysis and GSAP go, in the portal and in the connector.
4. **English everywhere but on screen.** On 24 December, 521 of the 1,379 test names of the portal were in Spanish, and some 700 lines in 240 files pointed at an issue of a repository that nobody outside can read.
5. **Contracts that only say what is promised.** `oiksys-frame-v1` has 19,000 words, most of them history. The audit in `capability-authorization.md` has 9,900, and only its rows about the portal speak of this repository.
6. **Fewer switches.** The server has 68 settings. Many only served to turn a change on little by little in the previous server. What is finished comes on, and its switch goes.

*Done when* a search for the retired names finds nothing, and a person who arrives today does not need to know the past to understand the code.

### 2. Any company

1. **An event is never lost.** They were delivered in the order of a number sorted as text.
2. **Plane, mail and passwords are optional.** The program knows from the installation what a company has. It does not guess it from an error.
3. **Roles and sections of the menu belong to the installation,** and a second invented company, a workshop without Plane, starts in every test run next to the agency. It is the check that this stage does not go backwards.
4. **Clients, not car dealers.** The month plan is made of brands and models, and some texts say «concesionario». What only an agency of that kind uses goes to its installation or to a module.
5. **A permission is asked for with the client's `cl_…` only,** once no piece sends the identifier of a Plane project.
6. **A permission to see a client that belongs to no application.** Today a client is seen through Anuncios, the CRM or a Plane project, so in the workshop somebody sees a client by having access to a CRM that is not there.
7. **An ordered menu for each role,** said by the installation next to its roles.

*Done when* the owner of the workshop does a day of work without meeting anything that belongs to an agency.

### 3. Installed, with real accounts

1. **A recipe:** portal, PostgreSQL, accounts (Authentik) and proxy, installed with few commands, with a first administrator, invitations and second factor.
2. **Trust:** restart, backup restored on another server, new version in and out.
3. **Events that survive a restore.** They are ordered by the transaction number of PostgreSQL, which starts again in a new server: after restoring a `pg_dump`, new events come before the place where each reader was, and are never delivered. The backup of the installer copies the whole data folder and passes the check; a `pg_dump` does not replace it.
4. **A fingerprint of each change of the database.** `src/db.mjs` keeps the number and the name of what it applied. If somebody edits an applied file, nobody notices.
5. **What the licences ask:** the notices inside each image, and a link in the portal to the source code of the version that is running.
6. **The connector against a real Plane.** 39 of its tests wait for one, and its sign-in has only been tried with doubles.
7. **Somebody who tries to break it,** before real data goes in: an agent that only attacks an installation of its own, with the list of what must hold in [SECURITY.md](../SECURITY.md).

*Done when* somebody who has not taken part installs it from the documentation alone, invites a person and restores a backup.

### 4. The interface

It has [a plan of its own](interface-plan.md), with its [research](interface-research.md) and its [technical base](interface-foundation.md): from 22 entries in the menu to six, one list in Inicio with what waits for each person, and a page for each client where every application puts its part.

A proposal the owner can touch comes first, with invented data. Nothing beyond it is built until the owner says yes, and then it is built page by page, each one usable when it lands.

### 5. An application, one file

Adding a module means writing its name by hand in many lists: menu, permissions, signed pass, reserved names and database. If one is missed, nothing fails until someone uses it. [The proposal](one-file-per-module.md) removes the lists, with three changes:

- One format for tools and modules, not two.
- The company decides which modules are on and which roles see them, not the module.
- It reaches every list. Reserved names, for instance, are written both in the kit and in the portal, and a rule of the database only admits four application names.

The file also says where the application shows itself: its rows in Inicio, its block in the page of a client, its entry in the menu, and its actions. Otherwise each one would have to be written into the interface.

The command that publishes a tool comes with this stage. Today the kit takes a tool as far as the proposal, and nobody can put it in a portal without copying files by hand.

*Done when* an invented module in a temporary folder shows in the menu, can be granted, answers 401 without a session and disappears when its folder is deleted, and when a tool made with the kit is published, updated and taken back by somebody who does not program.

### 6. The applications

They stayed in the previous repository. Each one is a task of its own, with its tests, and comes in as a module of stage 5. The order is set by what the first company needs, not by what is easiest.

| Application | What it does | Size there | Before bringing it |
|---|---|---:|---|
| Events | Carries notices between modules | 52 files | Needed by the others |
| Agents | Agents with an identity of their own | 69 | See [the ideas](#what-could-be-added) |
| Reception | Work that comes in | 44 | |
| Incidencias | Faults and requests, over GitHub | 14 | Its page is already here |
| CRM | Contacts, appointments and sales | 152 | Decide if a free CRM does it |
| Anuncios | Advertising of each client | 1,027 | Belongs to agencies |

### 7. Open the repository

It can be done at any moment before opening it, in this order. Copies made by others cannot be recalled, so the last point is the last.

1. **Write who holds the copyright** next to each licence: `LICENSE`, `devkit/LICENSE`, `devkit/base/LICENSE`, `devkit/ui/LICENSE` and the one of the example tool. The owner decides whose name.
2. **Complete the notices** in `THIRD_PARTY_NOTICES.md` and inside each build: the SDK of Plane for Python is missing from the summary, and the build of a tool carries none of those of React, Radix UI, `clsx`, `tailwind-merge`, Lucide and `devkit/ui/`.
3. **A clean history.** Every commit carries a personal email address as author, and earlier versions of the test data had real makes of cars, addresses under domains that are not reserved for examples, and an offer whose figures have no known origin. The simplest way is a new repository that begins with one commit of the final state, with an address of the project as its author, and this one kept private as the archive.
4. **Review what is not in the files:** the text of the pull requests, the names of the branches and the settings of the repository. Turn on the private report of vulnerabilities that `SECURITY.md` announces.
5. **Look for secrets once more** in the exact history that is going to be published, and open it.

### Upkeep

None is urgent. The first two are good first tasks.

| Task | Why |
|---|---|
| An automatic check of style and common mistakes (a linter), for JavaScript and Python | There is none. Free software does it: choose it, do not write it |
| A test that fails when Spanish appears outside the string files, or a retired name comes back | So that stage 1 does not have to be done again |
| 81 of the 220 checks of the portal that something must fail accept any error | They pass even if it fails for another reason, such as a typo. Begin with identity, permissions and consent |
| Split `src/server.mjs` by area, with no change in what it answers | 1,757 lines with nearly all the routes |
| Run the tests by themselves on each change | They do not, to avoid the cost while the repository is private. When it is public, GitHub does it for free |
| Two tests that depend on the speed of the machine: the one-second limit of the search, and an answer lost when the connection is cut | They failed once each with three whole runs at the same time |
| The connector keeps its state in one file, so two copies cannot run at a time | It matters only if one is not enough |

## What could be added

**Nothing in this section is decided or built.** The first one was proposed by the owner on 25 December, without approving it yet. The others come from comparing what is here with what other products did, and what happened to them. Each one needs its own yes.

A **piece** is what one agent writes and another reviews: here, between half an hour and three hours.

| Idea | What a person gains | Cost | When |
|---|---|---|---|
| **A. Requests between people and their agents** | A person's agent asks the area that knows, instead of its owner carrying the message. The answer stays for whoever needs it next | A demonstration with invented data, 3 pieces. The real thing, 6 to 8: where requests are kept, the page, five actions for agents, and who may see each one | The demonstration, any day after stage 1. The real one, after stages 3 and 5 |
| **B. Rules for applications made outside** | An application says its licence, where its source is, how it erases the data of a person, and for how many days a deletion can be taken back | 1 piece now. Later it needs a second version of the format, and applications already made would have to be changed | With stage 5, before publishing the format |
| **C. A confirmation the agent cannot give itself** | Before something that cannot be undone, the person sees the exact change in the portal and accepts or refuses | 2 pieces | Before agents work with real data |
| **D. Backups that prove they can be restored** | Administración says «last copy today, restored and checked on Sunday», and an update does not start if its copy fails | 2 pieces, and storage outside the server, which costs money | After stage 3 |
| **E. A page that says what is wrong** | «Mail does not go out», with what to do. On the first day it is the installation guide | 1 piece | After stage 3 |
| **F. My agents** | Each person sees the agents they connected, what each one changed and when, undoes it or disconnects it | 1 or 2 pieces | After stage 3 |
| **G. Install an application made elsewhere** | An administrator pastes an address, sees who answers for the application, what it reads and whether it passed the checks, and installs it | 4 pieces for those that are only a page. Those with a server, more | After stages 5 and 7 |
| **H. An application brings its actions for agents** | What an application can do reaches everybody's agents, with the same permissions and without touching the connector | 3 pieces | After G |
| **I. Outside text gives no orders** | An agent that has read a customer's mail needs the confirmation of C to change or send anything | 1 piece | After C |

**What I would choose:** B, because it is cheap only now; C and D, because without them nobody should put real work here; and the demonstration of A, which shows whether the idea works before touching anything real.

**What supports it**

- **C.** The connector already asks for a confirmation, but the agent can give it: the code says that it «does not prove that the person has seen it» (`mcp/plane_mcp/confirm.py`). In April 2026 an agent [deleted a production database](https://blog.railway.com/p/your-ai-wants-to-nuke-your-database) with a key it found. DigitalOcean [ties each approval to the exact arguments and uses it once](https://docs.digitalocean.com/products/managed-agents/action-gateway/how-to/configure-server-side-approval/), and says that the agent should not approve its own action.
- **D.** GitLab lost data in 2017 because its copies [had failed in silence and nobody was responsible for testing them](https://about.gitlab.com/blog/postmortem-of-database-outage-of-january-31/). Cloudron [does not update if the copy fails](https://docs.cloudron.io/updates). There is free software for the copies; ours would be the restore test and the line in Administración.
- **G.** Cloudron installs from [a file with the versions at a public address](https://docs.cloudron.io/packaging/versions). Obsidian reviewed by hand [until it could not keep pace](https://obsidian.md/blog/future-of-plugins/), and now checks every version automatically.
- **H.** WordPress [does the same](https://developer.wordpress.org/news/2026/02/from-abilities-to-ai-agents-introducing-the-wordpress-mcp-adapter/): only what is marked as public reaches agents.
- **I.** The British cybersecurity centre says that hidden orders [may never be completely prevented](https://www.ncsc.gov.uk/blog-post/prompt-injection-is-not-sql-injection) inside the model, so the limit has to be outside. A needs it too, because there agents read what other agents wrote.

**What I would not add**

- **A second way to install.** Home Assistant [dropped two](https://www.home-assistant.io/blog/2025/05/22/deprecating-core-and-supervised-installation-methods-and-32-bit-systems/) because they gave more problems, and harder ones. PostHog [did the same](https://posthog.com/blog/sunsetting-helm-support-posthog) with one that 3.5% of its users had.
- **A shop reviewed by hand,** for what happened to Obsidian.
- **A chat, a workflow editor or a way to run agents of our own.** Each person brings their agent, and free programs already do the rest.

## How agents carry it out

The evidence behind this section is a study of 24 December 2026 of how some thirty companies and people run several agents, and of why the previous team of permanent roles delivered so little. Two findings weigh most. Reviewing never showed that something did not work for a person; using it did. And what blocks a small team is not writing code but finished work that waits for somebody.

### Who does what

| Role | What it does | How long it lives |
|---|---|---|
| **Coordinator** | Chooses the order, writes the task, joins what is reviewed, uses it before delivering it and asks the owner. It does not write the code. The state lives in the tracker and on GitHub, so another one can go on if it falls | Permanent, one for the whole area |
| **Author** | One result, in its own folder, branch and container. It decides how | Opens for the task, closes when it is joined |
| **Reviewer** | Another program than the author's, because they miss different things. It gets the request and the change, not the opinion of the coordinator. It runs it and looks for what breaks | One change, two rounds at most |
| **Operator** | Only when something has to be **run** and not written: it installs from the documentation alone, starts the whole demonstration, or walks it as the owner, an employee and a guest. It has written nothing of what it tries | One run |
| **Judge** | Only to choose between two **finished** alternatives that no test can score. It does not know who made each one, and the criteria are written first. It never approves changes or decides whether to go on | One choice |

So there are operators and judges, but as jobs that end. A permanent judge was dropped by most of those who tried one, and a permanent operator becomes the queue everybody waits in.

### Which agent

| Work | Agent and effort | Reviewed by |
|---|---|---|
| Interface, what a person reads, planning | Claude Opus 5.6, extra high | Codex |
| Server, permissions, database, connector, installation | Codex GPT-6.3 Astra, extra high | Claude |
| Translating, moving and cleaning, when a test says if it is right | Claude Opus 5.6, high. A cheaper model if the first files come out right | Codex |
| Trying it as a person would | The program that did not write it, high | Nobody: it brings pictures and steps |

### How many at once

Three limits, and the lowest one counts:

1. **Files.** Two authors never write in the same files. Where it cannot be avoided (`src/server.mjs`), each keeps to its part and takes `integration` often. Several agents on one goal, a **fleet**, only when the work splits by folders and something outside the agents says what is right: translating the tests, one agent for each quarter of them, is the clear case here.
2. **Memory.** An agent takes 0.2 GB and its container almost nothing at rest. What fills the machine is what they run: an open example portal, 0.45 GB, because its database runs inside it; a browser, 0.5 GB; a whole test run, up to 3.5 GB. On 25 December six runs coincided with nine open portals, the containers reached 22 GB of 26, and the machine stopped answering for three minutes. Since then all containers together may use 17.4 GB, and the other 8 are always for the agents and the system. Whole runs and browsers take turns, two at a time, and each agent has one portal open at most.
3. **Attention.** Five results open at a time is as much as the coordinator can check by using them.

In practice: **four or five authors and two reviewers**.

### The way of a change

1. The task says the request in the owner's words, the result, what the agent cannot know and the real limits. Not the steps.
2. The author delivers a pull request against `integration`, with the tests of the files it touched, what was tried by hand and what nobody tried. The coordinator runs the whole suite once for everybody, on the open changes joined together: eight agents running it each on their own is what filled the machine.
3. The reviewer answers `READY` or `NOT READY` for one exact commit, showing each fault happening. Only a fault that can be shown holds it back.
4. The coordinator uses it and joins it as one commit of `integration`, so that it can be taken out alone.
5. After each join that changes what is seen, an operator walks the whole demonstration.
6. The owner tries the demonstration and decides once: `integration` goes into `main`, whole or without some piece.

`integration` exists so that nothing waits for the owner to go on, and nothing reaches `main` without the owner. It lives as long as the owner has something to decide, and starts again from `main` after each yes.

### When to stop

| Sign | What is done |
|---|---|
| A change needs a third review | Stop. The fault is in the task: write it again, or give it to another agent |
| The same failure twice | Change the task, the way or the agent. Repeating fails the same way |
| An hour without a commit or a message | Look at what it is doing. If it goes round in circles, start again from what is pushed |
| It needs something only the owner decides | Leave the question with a recommendation, and go on with another piece |
| `pnpm test` fails on `integration` | Nothing else is joined until it passes |
| Memory under 3 GB, or little left of the weekly allowance of an agent | Open nobody. Finish what is begun |
| What it makes is no longer useful | Stop it and keep its branch |

**While the owner is away,** the coordinator leaves itself a warning every hour, so that a silent failure is noticed. The owner gets one summary on coming back, not a stream of news.

## What the owner decides

| Decision | What I recommend | What waits for it |
|---|---|---|
| Whether what is in `integration` goes into `main` | Yes, after opening the demonstration | The next round, which starts from `main` |
| Where the first real installation goes, and who enters first | A machine of its own in the company's server; the owner and two or three people with different roles; no client data for the first two weeks | The end of stage 3, and with it the order of stages 5 and 6 |
| Which of the [ideas](#what-could-be-added) are built | B, C, D and the demonstration of A | Only each one of them |
| How the interface is arranged, and the logo of the corner | They are shown apart, each with its own demonstration. The design is decided: the blue one | Stage 4 |
| Whose name goes next to the licences | One name, person or company, for every part | Stage 7 |
| When the repository is opened | When the first installation has held real work for a month | Stage 7, last point |
| Whether the commands of the kit have English names too (`create` besides `crear`) | No. Whoever types them reads Spanish, and it would be a second set of names to keep | Nothing |
