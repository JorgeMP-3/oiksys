# Piezas, Plan, Webs and Resultados out of the portal

**Since 30 December 2026 the four leave now, in [block 1 of the plan](plan.md#now),** without waiting for two people to use Campañas, and nothing is built in their place: Plane does that work. Below is the proposal of the day before, which built Campañas.

Proposal of 29 December 2026, corrected the same day after another agent tried to prove it wrong. Nothing here is built. [The Core](core.md) says that these four leave the portal, because they serve an agency.

**Recommendation: build one small thing now, «Campañas».** One person uploads a picture, and another approves it or asks for a change. It is an application installed like Citas. **About seven hours, with its review.** The rest waits until two people have used it more than once.

A company that installs OikSys today has none of the four, so nobody is waiting for them to leave.

## The first piece

**Example.** Nora uploads «Cartel de Reyes», for the bakery, from her computer. Marta, who looks after the bakery, finds it in Inicio on her phone, opens it and writes «El precio es 12 €, no 21 €». Nora uploads version 2. Marta sees it and approves it. A week later either of them knows which file is the good one: `cartel-reyes-v2.psd`. Luis, who does not have the bakery, sees nothing.

**What it has**
- A list, and a page for each piece: client, name, day it is needed, versions, and what was said of each. A version keeps its picture and the name of the original file. The file itself stays where it is.
- [The screen that the owner chose](https://github.com/JorgeMP-3/oiksys/issues/108): while somebody writes a change, there is no «Aprobar».
- A row in Inicio that opens the piece: for whoever may approve, when a version waits, and for whoever uploaded it, when a change is asked for.

**Rules for the builder**

| Rule | Why |
|---|---|
| **It is approved only inside Campañas, once that picture has loaded.** Its rows in Inicio never carry `completion` | Inicio drops a picture that it does not know and still draws the button (`applicationRows`, `home-model.js`). A page left open or an earlier portal would approve unseen |
| One write checks that the version is the last one and has no decision. Otherwise, 409. A pass with `canal` is refused | Two people at once, or a program instead of a person |
| **The manifest is final from version 1.0.0:** `timeout_s: 60`; actions `leer`, `editar` and `aprobar`; `inicio` and `cliente`, which may answer with an empty list; SQLite, 730 days | [`update-app`](install.md#update-an-application) can add actions or a way out but cannot change those fields, and reinstalling starts empty |
| An upload has two steps: the file goes to a private place, and a second, short request makes the version. It checks person, client and permission again. What is left half way is deleted after a day | The pass may have 3 seconds left when a file starts to arrive. If the answer is lost, asking again makes no second version |
| The browser draws the picture again as a JPEG, 2 MB at most. The server checks kind and size, and serves it with `nosniff` | It loses its place and date, and a page cannot pass for a picture |

**Where:** `deploy/campaigns/` and tests of its own. It starts from a copy of Citas, as Tareas did, and changes nothing in the portal, the kit or the installer. An application gets no names of people, so it says «tú» or «otra persona» and keeps the identifier: names arrive later without losing anything.

**Two halves, one delivery.** First, about four hours: install, upload, and see it on a phone. Then, about three: decide, Inicio, and the review.

**It is done when,** on an installed server:
1. The story above works with two accounts, one on a phone, and Luis gets a 404.
2. `update-app` to 1.0.1 keeps pieces, pictures and permissions, and a failed update goes back.
3. A slow upload arrives, one that is cut leaves nothing, and a second decision is refused.

**What says whether to go on:** a designer and the person who really approves do one correction, and both name the good file without asking each other. If the second time they go back to the chat, or the one who approves is a client of the agency, the rest is not built as it is written here.

## What comes after, in this order

| | Part | Hours | Touches | Not beside |
|---|---|---|---|---|
| **1** | **The names of people,** for any application | 2 | `src/permissions.mjs`, its contract | Part 1 of [the ways](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/plan-one-way-of-working/docs/one-way-of-working.md): same file |
| **2** | **Plan, by month,** inside Campañas, with the four steps the owner chose: offer, legal text, piece, publication | 4 | `deploy/campaigns/` | – |
| **3** | **Piezas, Plan and Resultados leave the portal.** `/api/sections/plan` stays: the daily tasks of Inicio read it. `/api/sections/planner` goes, with the monthly page and its block in the page of a client | 4 to 6 | `src/server.mjs`, `pages.js`, `menu-model.js`, Inicio, Clientes, the example | Parts 1 and 2 of the ways, and anything on Inicio |
| **4** | **A public address for an application,** accepted by whoever installs | 4 | `deploy/server/`, `devkit/modules/application.mjs`, the contract of applications | Other work on the installer |
| **5** | **Webs as an application:** upload, compare, approve and withdraw | 8 | `deploy/websites/` | After 4 |
| **6** | **Webs leaves the portal** | 3 | The same as 3 | After 3 and 5 |

**At the same time:** 2 and 4, which touch different files. 3 and 6 edit the same ones, so never together. Plan goes with Piezas because its step «Pieza» is that approval, and applications cannot ask each other. Resultados has no figures of its own: it comes back with [Anuncios](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/ads-research/docs/ads-research.md). Nothing is imported: no company installed with our installer can have webs in the portal, and the other three keep nothing there.

**Before Webs moves: how a public preview is withdrawn.** Today it cannot be. A discarded version still opens for anybody with the link, browsers may keep it for a year, and the database refuses to delete it. Recommended:
- **Who:** whoever may approve. Discarding withdraws the link at once, and the page says so.
- **How long:** 90 days, and whoever may approve can extend it. Then the files are deleted, and the record stays.
- **The link:** with a part that cannot be guessed, and without copies kept in browsers. What somebody has already downloaded cannot be recalled.
- **After restoring a backup:** every preview is closed until somebody opens it again, because the backup does not know what was withdrawn later.

## What stays out

Video and PDF, guests who approve, approving from Inicio, uploading a web from a program, bringing pieces from Plane, and agents. When *One action* gives agents a way in, they may read and propose here, never approve.

## How sure this is

- **Read in the code:** the reasons in the table of rules, and what is said of `plan`, `planner` and Webs.
- **Tried:** a slow upload of 5 MB fails with `timeout_s: 5` and arrives with 60. By the other agent: an update that adds `inicio` or `cliente` is refused, and a discarded web answers 200.
- **Supposed:** the hours. Citas took about seven and a half from its first commit until it was joined, with its part of the portal, which this does not have. Also that 2 MB is enough to judge a design, and the space, 200 MB for each 100 versions, in every nightly copy too.

## What only the owner decides

| Question | Recommended |
|---|---|
| **Before starting:** is Campañas built, with designers uploading the picture to approve? | **Yes,** the first piece only |
| Before part 3: does Resultados wait for Anuncios? It changes a line of the Core that he accepted | **Yes** |
| Before part 5: is a preview withdrawn as written above? | **Yes** |
| Do the clients of the agency approve by themselves? | **Not now.** It opens the permissions of the Core to guests |
