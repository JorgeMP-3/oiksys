# The plan

What OikSys lacks and in what order it is done, what could be added, and how agents carry it out. Written on 2026-12-25 for the owner, who chooses, and for whoever takes the next piece of work.

**In short**

- **The goal does not change:** any company installs its own OikSys, its people and their agents work in it under the same permissions, and anybody can build an application for it.
- **What it lacks most is being used.** It can be installed on a server from one page of documentation: an agent that had never seen it did so, with invented people. Nobody has worked in it yet. So a first installation comes first, small and without client data, and what happens in it will change the order of the rest.
- **Agents do it in small pieces.** One writes, another program reviews, and somebody uses the result before it is delivered. There are no permanent operators or judges.

[Where it stands](#where-it-stands) · [What is missing](#what-is-missing-in-order) · [The next round](#the-next-round) · [What could be added](#what-could-be-added) · [How agents carry it out](#how-agents-carry-it-out) · [What the owner decides](#what-the-owner-decides)

## Where it stands

What is on the left was tried with invented data. Nobody has done what is on the right.

| It can be done | It has not been done |
|---|---|
| Work in one interface, with one design, on a computer and on a phone | Work in it every day |
| Run a company with Plane and another without it, each with its own roles and menu | Connect it to a real Plane: the connector has only met doubles of it |
| Install it with accounts, second factor and invitations; restore a backup on another server; update, and go back | Send an invitation through a real mail service, or get a public certificate |
| Add an application from one manifest, and publish, update and withdraw a tool with one command | Do it with an application made by somebody from outside |

## What is missing, in order

Stages 1, 2 and 3 touch different files, so they go at the same time. The order says which one goes first when there is not room for all.

| Stage | It ends when |
|---|---|
| [1. The first real installation](#1-the-first-real-installation) | Three people with different roles have worked in it for two weeks |
| [2. The interface](#2-the-interface) | Each of its pages is as the owner approved it, on a computer and on a phone |
| [3. What is left over](#3-what-is-left-over) | A person who arrives today does not need to know the past to understand the code |
| [4. The applications](#4-the-applications) | The first company does in OikSys the work it asked for |
| [5. Open the repository](#5-open-the-repository) | Anybody can read it, install it and improve it |

### 1. The first real installation

1. **Where, and who enters.** [The owner decides it](#what-the-owner-decides).
2. **Somebody tries to break it.** An agent that only attacks an installation of its own, with the list of what must hold in [SECURITY.md](../SECURITY.md). Nobody from outside has reviewed the security of OikSys either; that is worth asking for before it holds data of clients.
3. **Real mail and a real certificate.** The two things that the rehearsal could not try.
4. **The connector against a real Plane,** if that company has one. 39 of its tests wait for it, and its sign-in has only been tried with doubles.
5. **Events that survive a restore.** They are ordered by the transaction number of PostgreSQL, which starts again in a new server: after restoring a `pg_dump`, new events come before the place where each reader was, and are never delivered. The backup of the installer copies the whole data folder and does not have this fault; a `pg_dump` does not replace it.
6. **Before the data of clients go in:** a confirmation that an agent cannot give itself, and backups that prove they can be restored. They are ideas [C and D](#what-could-be-added), and the owner chooses.

### 2. The interface

It has [a plan of its own](interface-plan.md), with its [research](interface-research.md) and its [technical base](interface-foundation.md): from 22 entries in the menu to six, one list in Inicio with what waits for each person, and a page for each client where every application puts its part.

A proposal the owner can touch comes first, with invented data. Nothing beyond it is built until the owner says yes, and then it is built page by page, each one usable when it lands.

### 3. What is left over

1. **The code in English.** Names of functions, files and folders in `src/`, `modulos/` and `deploy/`, and the descriptions of `openapi/`. Texts of the screen that are still inside the logic go to their text files.
2. **Contracts that only say what is promised.** Most are done. The longest one, `oiksys-frame-v1`, still tells its history.
3. **Fewer switches.** The server reads 59 settings, and some twenty only turn something on or off. Many served to turn a change on little by little in the previous server. What is finished comes on, and its switch goes; what needs a key or a folder is on when it has it.
4. **A permission is asked for with the client's `cl_…` only.** The identifier of a Plane project is still accepted. It opens nothing to anybody who did not have it, but it is a second way of asking that no contract needs, and the connector still uses it.
5. **Clients, not car dealers.** Some texts still say «concesionario», and the month plan is made of brands and models. What only an agency of that kind uses goes to its installation or to a module.

### 4. The applications

They stayed in the previous repository. Each one is a task of its own, with its tests, and comes in as [a module with one manifest](one-file-per-module.md). The order is set by what the first company needs, not by what is easiest.

| Application | What it does | Size there | Before bringing it |
|---|---|---:|---|
| Events | Carries notices between modules | 52 files | Needed by the others |
| Agents | Agents with an identity of their own | 69 | See [the ideas](#what-could-be-added) |
| Reception | Work that comes in | 44 | |
| Incidencias | Faults and requests, over GitHub | 14 | Its page is already here |
| CRM | Contacts, appointments and sales | 152 | Decide if a free CRM does it |
| Anuncios | Advertising of each client | 1,027 | Belongs to agencies |

### 5. Open the repository

It can be done at any moment before opening it, in this order. Copies made by others cannot be recalled, so the last point is the last.

1. **Write who holds the copyright** next to each licence: `LICENSE`, `devkit/LICENSE`, `devkit/base/LICENSE`, `devkit/ui/LICENSE` and `example/LICENSE`. The owner decides whose name.
2. **Complete the notices** in `THIRD_PARTY_NOTICES.md` and inside each build: the SDK of Plane for Python is missing from the summary; the image of the connector lacks the licence of OikSys and those of its packages, and has to say where the source of `certifi` is; the build of a tool carries none of those of React, Radix UI, `clsx`, `tailwind-merge`, Lucide and `devkit/ui/`.
3. **A clean history.** Every commit carries a personal email address as author, and earlier versions of the test data had real makes of cars, addresses under domains that are not reserved for examples, and an offer whose figures have no known origin. The simplest way is a new repository that begins with one commit of the final state, with an address of the project as its author, and this one kept private as the archive.
4. **Review what is not in the files:** the text of the pull requests, the names of the branches and the settings of the repository. Turn on the private report of vulnerabilities that `SECURITY.md` announces.
5. **Look for secrets once more** in the exact history that is going to be published, and open it.

### Upkeep

None is urgent. The first two are good first tasks.

| Task | Why |
|---|---|
| An automatic check of style and common mistakes (a linter), for JavaScript and Python | There is none. Free software does it: choose it, do not write it |
| 81 of the 220 checks of the portal that something must fail accept any error | They pass even if it fails for another reason, such as a typo. Begin with identity, permissions and consent |
| Split `src/server.mjs` by area, with no change in what it answers | 1,787 lines with nearly all the routes |
| Run the tests by themselves on each change | They do not, to avoid the cost while the repository is private. When it is public, GitHub does it for free |
| A test of the search that depends on the speed of the machine | It meets the limit of one second of the search itself when three whole runs coincide |
| The connector keeps its state in one file, so two copies cannot run at a time | It matters only if one is not enough |

## The next round

It starts from `main`, when the owner has said yes to what is in `integration`. Each piece has files of its own; where two share them, the table says which one waits.

| Piece | Writes → reviews | Where | Waits for |
|---|---|---|---|
| **The first real installation.** An agent does it with `docs/install.md` and the owner's data, and stays for the first days | Codex → the people who use it | A server. Its faults, in `deploy/server/` | Where it goes, and who enters |
| **What the security review flags** | Codex → Claude | the files its report names | The review (started today) |
| **Inicio, as the owner approves it** | Claude → Codex | `public/_frame/v1/`, `src/render-frame.mjs` | The owner's yes to the proposal |
| **Fewer switches,** and then permissions with `cl_…` only | Codex → Claude | `src/config.mjs`, `src/server.mjs`, the permissions, `mcp/` | Nothing. The second follows the first |
| **Events that survive a restore** | Codex → Claude | The outgoing events and one migration | Nothing |
| **The idea the owner chooses** | C and D: Codex → Claude. B: Claude → Codex | C: `mcp/` and a page. D: `deploy/server/` and Administración. B: `docs/contracts/` and `devkit/` | The owner's yes |
| **A linter** | Claude → Codex | Every file, so it goes alone, at the end | The others |

It is one day of work for four or five authors, without counting the first installation, which lasts as long as people use it. What it costs is in [how much a day costs](#what-a-day-costs).

## What could be added

**Nothing in this section is decided or built.** The first one was proposed by the owner on 25 December, without approving it yet. The others come from comparing what is here with what other products did, and what happened to them. Each one needs its own yes.

A **piece** is what one agent writes and another reviews: here, between half an hour and three hours.

| Idea | What a person gains | Cost | When |
|---|---|---|---|
| **A. Requests between people and their agents** | A person's agent asks the area that knows, instead of its owner carrying the message. The answer stays for whoever needs it next | A demonstration with invented data, 3 pieces. The real thing, 6 to 8: where requests are kept, the page, five actions for agents, and who may see each one | The demonstration, any day. The real one, when the first installation has people in it |
| **B. Rules for applications made outside** | An application says its licence, where its source is, how it erases the data of a person, and for how many days a deletion can be taken back | 1 piece now. Later it needs a second version of the format, and applications already made would have to be changed | Before the first application comes in |
| **C. A confirmation the agent cannot give itself** | Before something that cannot be undone, the person sees the exact change in the portal and accepts or refuses | 2 pieces | Before agents work with real data |
| **D. Backups that prove they can be restored** | Administración says «last copy today, restored and checked on Sunday», and an update does not start if its copy fails | 2 pieces, and storage outside the server, which costs money | Before the data of clients go in |
| **E. A page that says what is wrong** | «Mail does not go out», with what to do. On the first day it is the installation guide | 1 piece | With the first installation |
| **F. My agents** | Each person sees the agents they connected, what each one changed and when, undoes it or disconnects it | 1 or 2 pieces | When the connector works against a real Plane |
| **G. Install an application made elsewhere** | An administrator pastes an address, sees who answers for the application, what it reads and whether it passed the checks, and installs it | 4 pieces for those that are only a page. Those with a server, more | When the repository is open |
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

Two things support this section: a study of 24 December 2026 of how some thirty companies and people run several agents, and of why the previous team of permanent roles delivered so little; and 25 December, when what is in `integration` was made this way with the owner away.

- **Reviewing did not show whether something works for a person; using it did.** The installer had passed all its checks when an agent that had never seen it followed its page. It found four faults: signing out did not sign out, and somebody could be left locked out.
- **The review by another program is worth its cost.** Fifteen of some thirty-odd changes were held back on their first review, each with a fault shown happening.
- **What waits is the joining, not the writing.** More than thirty changes went in between midday and six. What cost time was two changes that wrote the same document, and one large change that others were built upon.

### Who does what

| Role | What it does | How long it lives |
|---|---|---|
| **Coordinator** | Chooses the order, writes the task, joins what is reviewed, uses it before delivering it and asks the owner. It does not write the code. The state lives in the tracker and on GitHub, so another one can go on if it falls | Permanent, one for the whole area |
| **Author** | One result, in its own folder, branch and container. It decides how | Opens for the task, closes when it is joined |
| **Reviewer** | Another program than the author's, because they miss different things. It gets the request and the change, not the opinion of the coordinator. It runs it and looks for what breaks | One change, two rounds at most |
| **Operator** | Only when something has to be **run** and not written: it installs from the documentation alone, attacks an installation of its own, or walks the demonstration as the owner, an employee and a guest. It has written nothing of what it tries | One run |
| **Judge** | Only to choose between two **finished** alternatives that no test can score. It does not know who made each one, and the criteria are written first. It never approves changes or decides whether to go on | One choice |

So there are operators and judges, but as jobs that end. A permanent judge was dropped by most of those who tried one, and a permanent operator becomes the queue everybody waits in. On 25 December three operators were needed and no judge.

### Which agent

| Work | Agent and effort | Reviewed by |
|---|---|---|
| Interface, what a person reads, planning | Claude Opus 5.6, extra high | Codex |
| Server, permissions, database, connector, installation | Codex GPT-6.3 Astra, extra high | Claude |
| Translating, moving and cleaning, when a program can show that nothing else changed | Claude Opus 5.6, high | Codex |
| Trying it as a person would, or attacking it | The program that did not write it, high | Nobody: it brings pictures and steps |

### How many at once

Three limits, and the lowest one counts:

1. **Files.** Two authors never write in the same files. Where it cannot be avoided (`src/server.mjs`), each keeps to its part and brings `integration` in at the end. Several agents on one goal, a **fleet**, only when the work splits by folders and something outside the agents says what is right: a translation, with a program that compares both versions, is the clear case here.
2. **Memory.** An agent takes 0.2 GB and its container almost nothing at rest. What fills the machine is what they run: an open example portal, 0.45 GB, because its database runs inside it; a browser, 0.5 GB; an installation, 1.2 GB; a whole test run, up to 3.5 GB. On 25 December six runs coincided with nine open portals, the containers reached 22 GB of 26, and the machine stopped answering for three minutes. Since then all containers together may use 17.4 GB, and the other 8 are always for the agents and the system. Whole runs and browsers take turns, two at a time, and each agent has one portal open at most.
3. **Attention.** Five results open at a time is as much as the coordinator can check by using them.

In practice: **four or five authors and two reviewers**.

### What a day costs

Measured from 14:00 to 18:00, when the log begins: the designers' Claude account spent about eleven of its hundred weekly
points, and the Codex account about twenty-two. A full five-hour Claude window is worth some fifteen weekly points, so a
week holds six or seven of them. Through the afternoon the binding limit was never the allowance but the machine's memory:
the containers may use 17.4 GB together, and whole test runs and browsers take turns, two at a time.

### The way of a change

1. The task says the request in the owner's words, the result, what the agent cannot know and the real limits. Not the steps.
2. The author delivers a pull request against `integration`, with the tests of the files it touched, what was tried by hand and what nobody tried. The coordinator runs the whole suite once for everybody, on the open changes joined together.
3. The reviewer answers `READY` or `NOT READY` for one exact commit, showing each fault happening. Only a fault that can be shown holds it back.
4. The coordinator uses it and joins **that commit and no other**, as one of `integration`, so that it can be taken out alone.
5. After each join that changes what is seen, an operator walks the whole demonstration.
6. The owner tries the demonstration and decides once: that revision goes into `main`, whole or without some piece.

`integration` exists so that nothing waits for the owner to go on, and nothing reaches `main` without the owner. What the owner decides about does not move while they look at it: it has a branch of its own, and `integration` goes on.

### When to stop

| Sign | What is done |
|---|---|
| A change needs a third review | Stop. The fault is in the task: write it again, or give it to another agent |
| The same failure twice | Change the task, the way or the agent. Repeating fails the same way |
| An hour without a commit or a message | Look at what it is doing. If it goes round in circles, start again from what is pushed |
| It needs something only the owner decides | Leave the question with a recommendation, and go on with another piece |
| `pnpm test` fails on `integration` | Nothing else is joined until it passes |
| Memory under 3 GB, or little left of the allowance of an agent | Open nobody. Finish what is begun |
| What it makes is no longer useful | Stop it and keep its branch |

**While the owner is away,** the coordinator leaves itself a warning every hour, so that a silent failure is noticed. The owner gets one summary on coming back, not a stream of news.

## What the owner decides

| Decision | What I recommend | What waits for it |
|---|---|---|
| Whether what was joined on 25 December goes into `main` | Yes, after opening the demonstration | The next round, which starts from `main` |
| Where the first real installation goes, and who enters first | A machine of its own in the company's server; the owner and two or three people with different roles; no client data for the first two weeks | Stage 1, and the order of stage 4 |
| Which of the [ideas](#what-could-be-added) are built | B, C, D and the demonstration of A | Only each one of them |
| How the interface is arranged, and the logo of the corner | They are shown apart, each with its own demonstration. The design is decided: the blue one | Stage 2 |
| Whose name goes next to the licences | One name, person or company, for every part | Stage 5 |
| When the repository is opened | When the first installation has held real work for a month | The last point of stage 5 |
| Whether the commands of the kit have English names too (`create` besides `crear`) | No. Whoever types them reads Spanish, and it would be a second set of names to keep | Nothing |
