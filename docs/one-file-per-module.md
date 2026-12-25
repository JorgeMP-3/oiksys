# Adding a module with one file (a proposal, not built)

**Today.** Four files are edited by hand: the installation’s `roles.json` (menu, health, access of each role), `src/permisos.mjs`
(`APPS`), the proxy's `Caddyfile` and `MODULES` in `cambiar-upstream.py`. The code has more lists that go with them:
`IDENTITY_MODULES` in `src/identity/jwt.mjs` and the `OIKSYS_IDENTITY_MODULES` setting (the modules the portal signs
for), the reserved names in `src/herramientas.mjs`, `src/tool-registry.mjs` and the kit, `src/csp-informes.mjs`, and the
order in `src/views.mjs` and `src/nexus.mjs`. In the `Caddyfile`, Tableros is in nine places: the log, compression,
cache, its route, the error page and four of the internal service. Forgetting one does not fail when starting: it fails
when someone uses it.

**The file.** `modulos/<id>/module.json`, next to the module's code:

```json
{"id": "tableros", "path": "tableros", "page": true, "timeout_s": 5,
 "health": "/api/tableros/salud", "protected": "/api/tableros/v1/boards",
 "menu": {"label": "Tableros", "group": "general", "icon": "boards", "description": "…", "order": 80},
 "permissions": {"per_client": true, "actions": ["leer", "editar", "borrar"]},
 "roles": {"admin": "full", "studio": "full"}}
```

`path` is apart because `agente` lives in `/agentes/`; `page: false` is for those with only an API, like `eventos`.

**Who reads it.**

1. The portal: one `src/modules.mjs` reads the folder when it starts, checks it and gives the lists that today are
   written by hand. It stops if two share an `id` or `path`, use a reserved name or lack a field.
2. The proxy: a short script writes `modules.caddy` from the same files, and the `Caddyfile` imports it. A test
   compares both, so that a stale one does not get through. What only one module has (the ingestion of Anuncios and CRM,
   the panel of Agentes) goes in its own `modulos/<id>/proxy.caddy`, and is not forced into the JSON.
3. `cambiar-upstream.py`: reads `health` and `protected` instead of `MODULES`.

**What does not change.** The file grants nothing: a role without a permission still gets a denial, and each API checks
again. Adding one lets the portal sign identities for it, so it is reviewed like code.

**In what order.** First the portal, with a test that the lists come out identical to today's; then the proxy, comparing
the configuration Caddy loads before and after; last, deleting the lists. It is done when an invented module, in a
temporary folder, shows in the menu, can be granted, answers 401 without a session and disappears when its folder is
deleted, without touching another file.
