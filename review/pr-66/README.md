# PR 66, first review

Codex reviewed `9bf9e79` against `8e4be7b`. This branch holds only review evidence. Keep it separate from the product.

## Publishing after the upgrade

I ran the old portal and the proposed one against the same disposable PostgreSQL 18.4 database and Webs directory. I repeated the check from schema 34 (`8e4be7b`) and schema 35 (`8c61b02`). The accounts, Plane workspace, OpenID Connect provider and uploaded sites were synthetic.

Before upgrading, a Plane workspace administrator created two sites and rotated the key of the site linked to a project. Both keys published a version. The same person also had a personal token for reading their own permissions.

| Request | Before | Just after migration | Two visits with OikSys sign-in alone | After connecting Plane |
|---|---:|---:|---:|---:|
| Upload with the original key, no project | 201 | 401 | 401 | 201 |
| Upload with the rotated key, project member | 201 | 401 | 401 | 201 |
| Read with the existing personal token | 200 | 200 | 200 | 200 |

Both visits returned 200 from `/auth/session` with `plane_connected: false`. Migration 36 leaves the new columns empty. A successful response from Plane for the person who issued the current key fills them. That person can use **Conectar Plane**. A company with only Plane-dependent keys can lose all automated uploads until that happens.

I also checked these cases separately.

- A publisher with the local `studio` role could still upload to a site without a project immediately after the upgrade. Their project site needed Plane. An owner with Webs access generated a replacement key for it without connecting Plane. Uploading with the replacement returned 201. Rotation invalidates the old key, so the operator must also update the publishing job.
- With Vista and no Plane, both an owner and a local publisher could upload before and after the migration and on return to the old release. The personal read returned 200 throughout.
- Repeating migration applied no further steps. Both older releases recognized schema 36, read an existing session, updated the directory, published to existing sites and created a new site. Returning to the proposed version preserved all ten versions in each run. I switched application versions while retaining the database. I did not rehearse the whole server installer.

## Compatibility of published tools

Run the check from the repository root in the test container with the normal portal test database.

```sh
node --test --test-global-setup=test-support/tmp.mjs review/pr-66/tool-content.test.mjs
```

The check passes on `8e4be7b` and fails on `9bf9e79`. The sample documents contain no scripts, links or resource requests. The kit accepts all three at source and build time. The publication check now reports `invalid_html` for the last two. For a registered version already on disk, the page still opens but its document returns 404.

| Content | Document on 8e4be7b | Document on 9bf9e79 |
|---|---:|---:|
| `<main id="prebuilt">Agenda</main>` | 200 | 200 |
| `<main id="prerendered">Agenda</main>` | 200 | 404 |
| `<p>Contenido prerenderizado</p>` | 200 | 404 |

## Browser checks

I opened a tool in the portal and invoked the shipped confirmation dialog with a sample appointment. **Cancelar** had focus and **Confirmar** was disabled during the first second. A press that began early and ended late did not confirm. After the wait, a deliberate click or keyboard selection worked. Escape cancelled the operation.

| Viewport | Light | Dark |
|---|---|---|
| 390 × 844 | [Phone](phone-light.png) | [Phone](phone-dark.png) |
| 1280 × 800 | [Desktop](desktop-light.png) | [Desktop](desktop-dark.png) |

The team screen shows **Enlazar login** for Bea, an owner, when Ana is [another owner](link-owner.png). The button is absent when Ana is [an administrator without ownership](link-admin.png). These two pictures use the team UI test fixture. It omits branding and unrelated services, which accounts for the placeholders and unavailable panels. Separate HTTP tests checked the three documented operations.

## Scope and environment

The build succeeded. In the selected repository tests, 328 passed and one legacy invitation fixture was skipped. Eight additional checks passed, covering the two original report cases, four migration scenarios and two browser checks. The separate tool content test above reproduced the regression. I left the full suite to the coordinator.

Everything ran in a disposable 6 GB container with its own PostgreSQL 18.4. I used Node 24.24.0, pnpm 11.4.0, Git 2.53.0, the locked dependencies and Chromium 151.0.7922.34 with Playwright Core 1.62.1 and its browser libraries. The browser checks shared one reserved turn. I read the provider code in the pinned Authentik 2026.8.5 image and used a test OpenID Connect provider for the sign-in checks. I did not run Authentik or repeat the author's name lookup measurements. No software was installed on the host.
