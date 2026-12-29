# Piezas, Plan, Webs and Resultados out of the portal

Proposal of 29 December 2026. Nothing here is built. [The Core](core.md) says that these four leave the portal, because they serve an agency.

**Recommendation: two applications, not four.** «Campañas», with Piezas and Plan inside, goes first. Webs goes second. Resultados is not moved: it leaves the portal and comes back with Anuncios. **Nine parts, and the first two already serve.**

## What changes for a person

An agency that installs OikSys today gets none of the four. Three only draw what a modified Plane answers, and the installer never sets the address that Webs needs. A dentist does not see them today either, so the gain is for the agency.

**Example.** Nora uploads the picture of a poster for the bakery from her phone. Marta, who looks after the bakery, finds «Cartel de Reyes» in Inicio, opens it and writes «El precio es 12 €, no 21 €». Nora uploads version 2, and Marta approves that version. In Plan, the January campaign now has «Pieza» ticked, and still lacks its legal text. Luis, who does not have the bakery, sees nothing.

**The smallest version that serves:** parts 1 and 2. Upload a picture, ask for changes, approve. Without Plane, and without changing the Core.

## The doubts that decide it

| Doubt | Answer | Who has to do it |
|---|---|---|
| **Approve from Inicio** | Possible today: a row may have [one button with its own word](contracts/oiksys-work-v1.md#finishing-a-row-of-an-application), tied to a version. But it shows no picture, and nobody should approve what they do not see. Until part 4 the row only opens the piece | Core: the picture in the row |
| **Files** | They pass today with `timeout_s: 60`. With the 5 of Citas, a slow upload is cut. The browser reduces each picture to 2 MB. Video does not work: the gateway drops the header that players use | Kit: receiving and showing a picture |
| **The page of a client** | Exists: lines of text with a link. Enough | Nobody |
| **Who did it** | An application gets identifiers and no names, unless it [goes out to another program](contracts/oiksys-permisos-v1.md#questions-from-a-service) | Core |
| **A guest** | Sees nothing of an application. The link of a web opens for anybody who has it, as now | Nobody |
| **A public address** | No application has one, and Webs needs it | Core |
| **New permissions later** | `update-app` refuses them, and reinstalling starts empty. The first Campañas declares them all: see, edit, approve | Campañas |

**Why Piezas and Plan go together.** The step «Pieza» of a campaign is the approval of its piece, and applications cannot ask each other. Apart, they would need a new channel in the Core.

**Why Resultados is not moved.** It adds up adverts and sales that no installed company has. Those figures come with [Anuncios](https://github.com/JorgeMP-3/oiksys/blob/JorgeMP-3/ads-research/docs/ads-research.md), whose own plan has to change the way out first: it only takes [one key for each person and a project in every address](contracts/oiksys-way-out-v1.md#1-what-an-application-declares).

**Existing data.** Only Webs keeps any in OikSys, and no company installed with our installer can have it. Nothing is imported, and the old tables stay unused. If a company with webs appears, bringing them is one more part.

## The parts

Each is about four hours of one agent, with its review. The likeliest to grow are 7 and 9.

| | Part | What the owner tries | Touches | After |
|---|---|---|---|---|
| **1** | **Campañas: a piece with its picture** and its versions, installable. The kit gains the base of an application | Uploads a poster from the phone. Somebody without that client does not see it | `deploy/campaigns/`, `devkit/application/` | – |
| **2** | **Approve or ask for changes,** with [the screen he chose](https://github.com/JorgeMP-3/oiksys/issues/108). Row in Inicio, line in the page of the client | The story of Nora and Marta, with two accounts | `deploy/campaigns/` | 1 |
| **3** | **Core: a picture in a row of Inicio, and the names of people** | In Citas, reads who noted an appointment | `src/permissions.mjs`, Inicio, two contracts, Citas | – |
| **4** | **Plan,** by month, with the four steps he chose: offer, legal text, piece, publication. Approving from Inicio | Says what each campaign lacks without opening it | `deploy/campaigns/` | 2, 3 |
| **5** | **Core: a public address for an application,** declared by it and accepted by whoever installs | Opens a test page there without signing in. The portal does not open there | `deploy/server/`, contracts of applications | – |
| **6** | **Webs: upload a version** and see it at its address | Uploads a web and opens it on another phone | `deploy/websites/` | 1, 5 |
| **7** | **Webs: the screens of today,** moved: compare, approve, discard | The same as in the sample, now installed | `deploy/websites/` | 6 |
| **8** | **Piezas, Plan and Resultados leave the portal** | The example agency has Campañas, and the old addresses lead there | `src/`, `public/_frame/`, `deploy/example/` | 4 |
| **9** | **Webs leaves the portal** | The same, with Webs | As 8 | 7, 8 |

**At the same time:** 1, 3 and 5; then 2 and 6; then 4 and 7. Parts 8 and 9 go one after the other, and not beside other work on Inicio or Clientes. **Start with 1 and 2, and wait for the owner to try them before part 4.** Parts 3 and 5 serve other applications too.

**For whoever builds:**
- An approval is refused if there is a newer version, or if a program asks for it and not a person.
- The permission is checked before receiving a file and again before keeping it: the pass lasts 15 seconds, and an upload may last longer.
- From the earlier branches (`better-interface`, `piece-5-piezas`, `piece-6-resultados-plan`) take words, styles and plain functions. Their reads expect the modified Plane.
- The portal reserves the name `webs`: the application needs another identifier and path.

**What stays out:** video, PDF, guests who approve, uploading a web from a program, publishing adverts, bringing pieces from Plane, and the actions of the connector that need the modified Plane.

**What it supposes of the other plans.** *One action and one agent* gives agents a way into installed applications. Campañas joins it later, to read and propose, never to approve. *The day it is turned on* does not wait for this. Webs will need one more name and certificate. *One way of working* does not touch it.

## How sure this is

- **Read:** the contracts, the installer, Citas, Tareas, the server of Webs and the four screens. `installedMatrix` in `src/installation-roles.mjs` removes the four where there is no Plane or no address for Webs. Of the branches, only what they change and part of `better-interface`.
- **Tried** on 29 December, with the real `Gatewayfile` and an invented application: 5 MB at 250 KB/s fails after 6 seconds with `timeout_s: 5`, and arrives whole in 20 with 60. The header `Range` does not arrive.
- **Supposed:** the hours; that 2 MB is enough to judge a design; the space, 200 MB for each 100 versions, also in the nightly copies; and that an agency wants its pieces in OikSys.

**The cheapest way to find out whether it is wrong:** ask the owner the first question below before part 1. If pieces stay in Plane, Campañas has to read them there, and parts 1, 2 and 4 change.

## What only the owner decides

| Question | Recommended |
|---|---|
| Do designers upload to OikSys the picture to approve? | **Yes.** The working file stays where it is |
| Are Piezas and Plan one application, «Campañas»? | **Yes** |
| Does Resultados wait for Anuncios? It changes a line of the Core that he accepted | **Yes.** Today it would be an empty page |
| Do the clients of the agency approve pieces themselves? | **Not now.** It opens the permissions of the Core to guests |
