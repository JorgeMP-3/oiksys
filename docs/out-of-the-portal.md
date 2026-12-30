# Retiring the old portal pages

On 30 December 2026 the owner accepted [the removal](https://github.com/JorgeMP-3/oiksys/issues/364). The four steps were joined that day, in [block 1 of the plan](plan.md#now). Plane handles the work. It does not depend on use of Campañas or on building replacements.

| Order | What leaves | What stays |
|---|---|---|
| 1 | Unserved renderers for Inicio, Clientes, Guías, Noticias and Incidencias | The current pages, Ayuda and its old links, and the shared issues reader |
| 2 | Bandeja, the department summary and the old today route | Inicio, including its daily tasks |
| 3 | Piezas with Mi organización, monthly Plan and Resultados | The daily read at `/api/sections/plan`, installed applications and people in Administración |
| 4 | Webs, including its guide and catalogue entry | Stored versions, files and decisions |

Saved page addresses lead to their successors. Old names stay reserved, even where nobody has the corresponding permission. There is no data import or deletion. A company installed with the standalone installer never had these agency pages.

**Shared previews.** The former preview address and the example’s `/__vista/` give a plain [withdrawal notice](contracts/nexo-webs-v2.md) with HTTP 410. The sender must share a new address elsewhere. Previously cached files can still open for up to a year. A rollback can serve the files again.

## Earlier proposal for Campañas (29 December)

The following notes explain the dependencies of the old pages. They are historical. The new plan uses existing applications and does not ask for a new publishing application or for moving the monthly plan into Campañas.

### The first piece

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

**Earlier proposal for withdrawing a public preview.** The old service cannot do it. A discarded version still opens for anybody with the link, browsers may keep it for a year, and the database refuses to delete it. Recommended:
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
