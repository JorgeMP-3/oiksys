# A tool of OikSys · for agents

This tool was made with the OikSys kit and lives in its `herramientas/` folder. **The rules are in the `AGENTS.md` of the kit (`../../AGENTS.md`): read it before you change anything.** In short:

- Speak to the person in their language, in plain words: they probably do not program. You do the technical steps.
- Code, comments and tests in English. What is read on the screen, in Spanish, in `src/es.ts`.
- Read from OikSys only with `readCapability("<id>")` or `useCapability("<id>")` of `@oiksys/client`, and only what `oiksys-modulo.json` lists, with its exact permissions. `../../devkit catalogo` says what there is.
- Its own data is read and changed with `callOwnApi()`. The server applies the scope of the manifest (`alcance`) in each request, when it reads and when it writes.
- Keep `GET` and `POST /notes` working: the kit uses them to try the isolation. The other routes need tests of their own.
- The interface, with `@oiksys/ui`. Nothing from a CDN and nothing inline.
- Ask before you add a dependency. An exact version, from the public registry, and no `.pnpmfile`.
- Do not touch `oiksys/`. No secrets and no real data. Never ask the person for credentials, and never publish or deploy the tool.
- Before you say that something is done, `../../devkit comprobar .` has to pass.

In the manifest, do not write an identity (`id`, `uuid` or `identidad`). For `grupo` or `general`, change the sample name, title, description and email. Changing `nombre` or `ruta` of a published tool, or using the name of a retired one, does not keep it: `../../publishing.md`, «After the first version».
