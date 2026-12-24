# Next steps

What was found when the portal, the connector and the kit were joined in one branch, on 2026-12-24. **Nothing here is done:** each point changes how the program behaves, or needs a decision by its owner. They go in the order in which they are worth doing.

How each point is known: **measured**, it was run; **read**, it is in the code.

## 1. Bugs to correct first

| What happens | Where | Correction |
|---|---|---|
| **An event can be lost.** The portal delivers its events in the order of a number, but sorts it as text: 10 comes before 9. Whoever reads page by page receives 10, continues from there and never sees 9. Measured. Delivery is off by default (`OIKSYS_BFF_EVENTOS_SALIDA`), so it has to be corrected before turning it on | `src/eventos-salida.mjs`, lines 34 and 55: `ORDER BY txid` takes the text column of the `SELECT` and not the one of the table | `ORDER BY eventos_salida.txid`, and a test with events 9 and 10 read one by one |
| **The portal says «back in a few minutes» about what is not installed.** Measured | The page «no está disponible», `src/render-stand-in.mjs` | Tell a piece that is down from one that does not exist |
| **A permission can be asked with the identifier of a Plane project** instead of the client's. The audit found that it gives nobody more access, but it is a second way of asking that no contract needs. Read; finding 4 of [the audit](capability-authorization.md) | `src/permisos.mjs`, `src/clientes.mjs` | Accept only `cl_…` once no piece sends the other |

## 2. One interface and one name

It goes before adding anything, so that nothing is done twice.

1. **Remove the previous interface.** 35 of the 68 pages belong to it. First, compare page by page that the new one covers it. The bar that tools load (`public/_shell/v1`) stays until they have another. With it goes a small defect: if the browser paints the page while it is still arriving, or before its font, some blocks move a little (a layout shift of 0.006 at most, where 0.1 is already good. Measured on a busy machine).
2. **Remove the second build, `dist/nexo`,** and read the settings called `NEXO_…` under a new name, accepting the old one for one version. The first name appears in 62 files of `src/`, `public/` and `content/`.
3. **Remove what is retired:** Grapheus in the portal and its 51 actions in the connector, which are off. With them go 19 of the skipped tests of the portal.
4. **Remove GSAP** with the previous front page, or replace it with the browser's own animations. Its licence is not open.

## 3. A module, one file

Adding a module means writing its name by hand in many lists: menu, permissions, signed pass, reserved names and database. If one is missed, nothing fails until someone uses it. [The proposal](one-file-per-module.md) removes the lists. Three changes to it:

- One format for tools and modules, not two.
- The company decides which modules are on and which roles see them, not the module.
- It has to reach every list. Reserved names, for instance, are written both in `devkit/bin/devkit.mjs` and in `devkit/comprobar/comprobar.mjs`, and a rule of the database only admits four application names.

The command that publishes a tool comes with this step. Its two tests in the kit are skipped until then.

## 4. A company that is not an agency

1. **Plane, mail and passwords stop being required.** Decided: Plane is optional. Today `src/installation.mjs` refuses to start without their addresses, and most of Inicio (the home page) is read from Plane.
2. **Roles and sections go to the installation.** The eight roles are in `content/roles.json`, are those of an agency, and the kit repeats them.
3. **The screens speak of clients, not of car dealers.** «Concesionario» appears in nine files of `src/`, `public/` and `content/`, and the Plan screen is made of brands and models.
4. **A second invented company,** a workshop without Plane, started in every version together with the agency. It is the check that this step does not go backwards.

## 5. Install it and sign in for real

`pnpm start:production` starts the server alone, and nobody has run it from this repository. It needs:

1. A recipe that installs the portal, its database, the accounts and the proxy, with its way back.
2. A sign-in with real accounts, and the connector against a real Plane. Both have only been tested with doubles. 39 tests of the connector wait for that Plane or for its source code.
3. **A fingerprint of each change of the database.** `src/db.mjs` keeps the number and the name of what it applied, not its content: if someone edits an applied file, nobody notices.
4. **A link to the source code of the version that is running.** The AGPL asks for it when a changed version is offered over a network. There is none.
5. The notices of third-party work inside each image that is distributed.

## 6. Easier to maintain

None of these is urgent. The first two are good first tasks.

1. **Finish the change to English.** About half of the test names of the portal, most of those of the kit and part of the server's messages are still in Spanish. So are some folder names (`ejemplo/`, `modulos/`, `devkit/pruebas/`).
2. **Rewrite the comments that only point at an issue of the previous repository,** so that the reason is in the comment.
3. **Split `src/server.mjs`:** 1,757 lines with nearly all the routes. By area, with no change in what it answers.
4. **An automatic check of style and common mistakes** (a linter). There is none for JavaScript or Python.
5. **Run the tests by themselves on each change.** They do not, to avoid the cost while the repository is private. When it is public, GitHub does it for free.
6. **Two tests of the portal depend on the speed of the machine.** Measured: with three whole runs at the same time, one of the search (`tests/search.test.mjs`) and one of the body that is cut (`tests/bff-oauth.test.mjs`, «after 413, 415 or 429») failed once each. The first meets the limit of one second of the search itself; the second loses the answer when the connection is cut.
7. **The connector keeps its state in one file,** so two copies cannot run at a time. It matters only if one is not enough.

## Decisions for the owner

| Decision | Why it matters |
|---|---|
| **Does the shared interface (`devkit/ui/`) stay under the AGPL?** It was decided so on 2026-12-09: Apache for «only the kit and its templates» | The templates use that interface. Today nobody can make a closed tool from them, which was the reason to choose Apache for the kit. Either it goes to Apache too, or the kit gains a template without it |
| **Whose name goes in the copyright notice?** | The licence files carry the text of each licence and no holder. It has to be written before anyone from outside contributes |
| **When is the repository made public?** | GSAP has to be out first, private reporting of vulnerabilities has to be turned on, and the history has to be reviewed. Copies made by others cannot be recalled |
