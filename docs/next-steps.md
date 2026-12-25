# Next steps

What was found when the portal, the connector and the kit were joined in one branch, on 2026-12-24. **Nothing here is done:** each point changes how the program behaves, or needs a decision by its owner. They go in the order in which they are worth doing.

How each point is known: **measured**, it was run; **read**, it is in the code.

## 1. Bugs to correct first

| What happens | Where | Correction |
|---|---|---|
| **An event can be lost.** The portal delivers its events in the order of a number, but sorts it as text: 10 comes before 9. Whoever reads page by page receives 10, continues from there and never sees 9. Measured. Delivery is off by default (`OIKSYS_BFF_EVENTOS_SALIDA`), so it has to be corrected before turning it on | `src/eventos-salida.mjs`, lines 34 and 55: `ORDER BY txid` takes the text column of the `SELECT` and not the one of the table | `ORDER BY eventos_salida.txid`, and a test with events 9 and 10 read one by one |
| **The portal says «back in a few minutes» about what is not installed.** Measured | The page «no está disponible», `src/render-stand-in.mjs` | Tell a piece that is down from one that does not exist |
| **A permission can be asked with the identifier of a Plane project** instead of the client's. It opens no client to anybody who did not have it, but it is a second way of asking that no contract needs. Measured: `tests/capability-scope.test.mjs` keeps it as a finding | `src/permisos.mjs`, `src/clientes.mjs` | Accept only `cl_…` once no piece sends the other |

## 2. One interface and one name

It goes before adding anything, so that nothing is done twice.

1. **Remove the previous interface.** 35 of the 68 pages belong to it. First, compare page by page that the new one covers it. The bar that tools load (`public/_shell/v1`) stays until they have another. With it goes a small defect: if the browser paints the page while it is still arriving, or before its font, some blocks move a little (a layout shift of 0.006 at most, where 0.1 is already good. Measured on a busy machine).
2. **Remove the second build, `dist/nexo`,** and read the settings called `NEXO_…` under a new name, accepting the old one for one version. The first name appears in 62 files of `src/`, `public/` and `content/`.
3. **Remove what is retired:** Grapheus in the portal and its 51 actions in the connector, which are off. With them go 19 of the skipped tests of the portal.
4. **Remove GSAP** with the previous front page, or replace it with the browser's own animations. Its licence is not open: see [step 7](#7-before-making-it-public).

## 3. A module, one file

Adding a module means writing its name by hand in many lists: menu, permissions, signed pass, reserved names and database. If one is missed, nothing fails until someone uses it. [The proposal](one-file-per-module.md) removes the lists. Three changes to it:

- One format for tools and modules, not two.
- The company decides which modules are on and which roles see them, not the module.
- It has to reach every list. Reserved names, for instance, are written both in `devkit/bin/devkit.mjs` and in `devkit/comprobar/comprobar.mjs`, and a rule of the database only admits four application names.

The command that publishes a tool comes with this step. Its two tests in the kit are skipped until then.

## 4. A company that is not an agency

1. **Plane, mail and passwords stop being required.** Decided: Plane is optional. Today `src/installation.mjs` refuses to start without their addresses, and most of Inicio (the home page) is read from Plane.
2. **Roles and sections go to the installation.** The eight roles are in `content/roles.json`, are those of an agency, and the kit repeats them.
3. **The screens speak of clients, not of car dealers.** The connector gives real makes of cars as examples in one description (`_analysis_filters.py`) and reads the simulation of one lender (`offers.py`). «Concesionario» appears in nine files of `src/`, `public/` and `content/`, and the Plan screen is made of brands and models.
4. **A second invented company,** a workshop without Plane, started in every version together with the agency. It is the check that this step does not go backwards.

## 5. Install it and sign in for real

`pnpm start:production` starts the server alone, and nobody has run it from this repository. It needs:

1. A recipe that installs the portal, its database, the accounts and the proxy, with its way back.
2. A sign-in with real accounts, and the connector against a real Plane. Both have only been tested with doubles. 39 tests of the connector wait for that Plane or for its source code.
3. **A fingerprint of each change of the database.** `src/db.mjs` keeps the number and the name of what it applied, not its content: if someone edits an applied file, nobody notices.
4. **A link to the source code of the version that is running.** The AGPL asks for it when a changed version is offered over a network. There is none.
5. The licences and notices inside each image that is distributed: see [step 7](#7-before-making-it-public).

## 6. Easier to maintain

None of these is urgent. The first two are good first tasks.

1. **Finish the change to English.** The tests of the portal are done. What is left is on the pending list of `tests/english.test.mjs`, which says for each folder how many texts and names remain: `src/`, `modulos/`, `public/`, the connector, the kit and the example. Some folder names are still in Spanish too (`ejemplo/`, `modulos/`, `devkit/pruebas/`).
2. **Rewrite the comments that only point at an issue of the previous repository,** so that the reason is in the comment. The same check counts them; none is left in the tests of the portal.
3. **Split `src/server.mjs`:** 1,757 lines with nearly all the routes. By area, with no change in what it answers.
4. **An automatic check of style and common mistakes** (a linter). There is none for JavaScript or Python.
5. **Run the tests by themselves on each change.** They do not, to avoid the cost while the repository is private. When it is public, GitHub does it for free.
6. **Two tests of the portal depend on the speed of the machine.** Measured: with three whole runs at the same time, one of the search (`tests/search.test.mjs`) and one of the body that is cut (`tests/bff-oauth.test.mjs`, «after 413, 415 or 429») failed once each. The first meets the limit of one second of the search itself; the second loses the answer when the connection is cut.
7. **The connector keeps its state in one file,** so two copies cannot run at a time. It matters only if one is not enough.

## 7. Before making it public

It can be done at any moment before opening the repository, and in this order. Copies made by others cannot be recalled, so the last point is the last.

1. **Remove GSAP** (`public/vendor/gsap/`), or replace it. Its [licence](https://gsap.com/community/standard-license/) is not an open one. Done when `git grep -il gsap` finds nothing but this document.
2. **Write who holds the copyright** in a notice next to each licence: `LICENSE`, `devkit/LICENSE`, `devkit/base/LICENSE`, `devkit/ui/LICENSE` and `ejemplo/LICENSE`. It is a decision of the owner, below.
3. **Complete the notices.**
   - `THIRD_PARTY_NOTICES.md` counts three MIT projects in the connector. There are four: the SDK of Plane for Python is in `mcp/THIRD_PARTY_NOTICES.md` and not in the summary.
   - The image of the connector carries the notices of its adapted helpers, and not the licence of OikSys nor those of its packages. `mcp/Dockerfile` has to copy the first, and gather the MIT, ISC, BSD, Apache-2.0 and PSF-2.0 ones when it builds. `certifi` is under the [MPL](https://www.mozilla.org/en-US/MPL/2.0/): it also has to say where its source is.
   - The build of a tool (`dist/`) carries none. It needs those of React, Radix UI, `clsx`, `tailwind-merge`, Lucide and `devkit/ui/`.
   - Fonts travel with their [licence](https://openfontlicense.org/) next to them, also in a build.
   - Whoever uses a changed version over the network has to be able to get its source: it is the link of step 5.
4. **Prepare a clean history.** Rewriting the last pull request is not enough, because it is already in `main`.
   - Every commit carries a personal email address as author.
   - `AGENTS.md` named a company from `b4cb574` until 2026-12-24.
   - Earlier versions of the test data had real makes of cars, addresses under domains that are not reserved for examples, and an offer whose figures have no known origin.

   The simplest way is a new repository that begins with one commit of the final state, with an address of the project as its author, and this one kept private as the archive. The numbers of issues and pull requests in comments then stop leading anywhere.
5. **Review what is not in the files:** the text of the pull requests and issues, the names of the branches, and the settings of the repository. Turn on the private report of vulnerabilities that `SECURITY.md` announces.
6. **Look for secrets once more** in the exact history that is going to be published, and open it.

## Decisions for the owner

| Decision | Why it matters |
|---|---|
| **Does the shared interface (`devkit/ui/`) stay under the AGPL?** It was decided so on 2026-12-09: Apache for «only the kit and its templates» | The templates use that interface and `devkit comprobar` does not accept a tool without it. So today nobody can make a closed tool with the kit, which was the reason to choose Apache for it. The two opinions asked for on 2026-12-24 agree on Apache-2.0. What would change is below |
| **Whose name goes in the copyright notice?** | The licence files carry the text of each licence and no holder. It has to be written before anyone from outside contributes |
| **When is the repository made public?** | [Step 7](#7-before-making-it-public) has to be finished first |

### If the shared interface goes to Apache-2.0

Nothing of this is done. It is a change of texts, in one pull request:

1. Confirm that whoever decides holds the rights of all of `devkit/ui/src/`.
2. Put the text of `devkit/LICENSE` in `devkit/ui/LICENSE`, and `Apache-2.0` in `devkit/ui/package.json`.
3. Take `devkit/ui/tokens-shell.css` out of that folder, to `devkit/simulador/`, with a note that it stays under the AGPL: it is a copy of the portal's `shell.css`. `devkit/scripts/tokens.mjs`, `devkit/simulador/servidor.mjs` and `devkit/bin/preparar.mjs` name its place. The alternative is that the owner also offers those values under Apache.
4. Correct what says otherwise: the licence sections of `README.md`, `devkit/README.md` and `ejemplo/README.md`, and `devkit/base/LEEME.md`, `devkit/ui/ORIGEN.md` and `THIRD_PARTY_NOTICES.md` if it names it.
5. Run `../devkit/devkit preparar .` in `ejemplo/`, which renews its copy. Tools that already exist do the same.

The portal, the connector and the example tool stay under the AGPL, which admits Apache-2.0 parts inside.
