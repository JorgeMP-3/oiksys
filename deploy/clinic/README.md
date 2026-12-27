# Veterinaria Tres Sauces

A fictional, local installation for the interface proposal. From the repository root with the pinned
dependencies installed, run `OIKSYS_INSTALLATION_DIR=deploy/clinic node deploy/clinic/server.mjs`.
The server builds the portal into a temporary directory. Open <http://localhost:4395/>.
Keep it local. Anybody who can reach the demo can become its owner. Everything is discarded on exit.

| URL | Account | Directory and visits | Clinical notes | Incoming messages |
|---|---|---|---|---|
| [/next/?rol=admin](http://localhost:4395/next/?rol=admin) | Inés, management | All eight, administration | Yes | Yes |
| [/next/?rol=vet](http://localhost:4395/next/?rol=vet) | Lara, vet | Five | Yes | No |
| [/__entrar?quien=hugo](http://localhost:4395/__entrar?quien=hugo) | Hugo, vet | Four, by personal grant | Yes | No |
| [/next/?rol=assistant](http://localhost:4395/next/?rol=assistant) | Alba, assistant | Three | No | No |
| [/next/?rol=reception](http://localhost:4395/next/?rol=reception) | Elia, reception | All eight | No | Yes |

Assign the unclassified message in Inicio to Kira and read it under Reception on her page. Only
management and reception have that block. Try the last and next visit on a patient's page, and the
day and week at `/citas/`. Use the proposal strip to switch roles or restore the original work.
Sign out for the entry screen and logo.

Reception and management have the separate `llegada` grant for recording today's arrivals.
«Ha llegado» removes a visit from Inicio for everyone. Only the person who recorded an arrival
can undo it. Resetting the example clears all arrivals. With the change `said` of the [sample](../better/README.md), the
visit stays in Inicio as something that has already happened, with what the patient comes for.

- `site.json`, `public/brand/` and `theme.css` supply the identity and
  [vocabulary](../../docs/contracts/installation-vocabulary.md).
- `roles.json` sets the staff roles, order of menu entries and application eligibility.
- [One manifest](modules/appointments/oiksys-modulo.json) connects the schedule, its entry,
  home rows and patient summaries. Remove the manifest and restart to take them out.
- `server.mjs` runs the real portal and seeds its directory and grants. `day.mjs` holds the fixtures.
  `news.json` and `capabilities.json` are empty catalogues.
- `appointments.mjs`, `book.mjs`, `appointments.es.mjs` and `public/consultation.*` implement
  the example application. It runs in the demo process, checks live permissions and
  uses the frame's document renderer. A separately deployed application would run behind the
  [identity proxy](../../docs/one-file-per-module.md).

Run `node --test --test-global-setup=test-support/tmp.mjs tests/work-clinic.test.mjs tests/installation-vocabulary.test.mjs`
and `OIKSYS_INSTALLATION_DIR=deploy/clinic node --test tests/frame-tokens.test.mjs` in the test container.
