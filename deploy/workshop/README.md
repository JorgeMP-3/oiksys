# Taller Veta

A fictional carpentry workshop with a cutting calculator and its own client directory. Run `pnpm install --frozen-lockfile` once at the repository root, then `pnpm start:workshop`. Open <http://localhost:4394/>. This builds the workshop in a temporary directory, independent of the agency build. Set `PORT` to change the port. Stop with Ctrl+C to discard the database.

The browser starts as the owner. Use these links to change accounts. The guest and the unclassified account cannot see the team menu, tools or clients.

| Visit | What to check | Desktop | Phone |
|---|---|---|---|
| [Lucía Roble](http://localhost:4394/__entrar?quien=dueno) | Owner, all three clients, Administración and Lista de cortes | [Light](../../docs/images/workshop-owner-desktop-light.png) · [Dark](../../docs/images/workshop-owner-desktop-dark.png) | [Light](../../docs/images/workshop-owner-phone-light.png) · [Dark](../../docs/images/workshop-owner-phone-dark.png) |
| [Mateo Lino](http://localhost:4394/__entrar?quien=empleado) | Carpenter, Librería Papel de Río and Lista de cortes | [Light](../../docs/images/workshop-employee-desktop-light.png) · [Dark](../../docs/images/workshop-employee-desktop-dark.png) | [Light](../../docs/images/workshop-employee-phone-light.png) · [Dark](../../docs/images/workshop-employee-phone-dark.png) |
| [Clara Prado](http://localhost:4394/__entrar?quien=invitado) | Guest greeting and sign-out | [Light](../../docs/images/workshop-guest-desktop-light.png) · [Dark](../../docs/images/workshop-guest-desktop-dark.png) | [Light](../../docs/images/workshop-guest-phone-light.png) · [Dark](../../docs/images/workshop-guest-phone-dark.png) |
| [Administración](http://localhost:4394/equipo/) | Owner only, after signing in as Lucía | [Light](../../docs/images/workshop-admin-desktop-light.png) · [Dark](../../docs/images/workshop-admin-desktop-dark.png) | [Light](../../docs/images/workshop-admin-phone-light.png) · [Dark](../../docs/images/workshop-admin-phone-dark.png) |
| [Bruno Olmo](http://localhost:4394/__entrar?quien=pendiente) | Unclassified until the owner changes his membership | | |

The short links are `/next/?rol=admin`, `?rol=carpentry`, `?rol=client` and `?rol=pendiente`. In Inicio, create a to-do
for Librería Papel de Río and assign it to Mateo. Sign in as Mateo in another browser to complete it.
Try `?guardar=403`, `409`, `503` or `perdido` to simulate failed writes in this browser and `?guardar=ok` to restore them.

To capture these views again, run `OIKSYS_WORKSHOP_SCREENSHOTS=/tmp/workshop-pictures node --test --test-name-pattern=workshop tools/start.test.mjs` at the repository root.

### Lista de cortes

Start with an empty list. Enter 80 cm and 6 pieces, then add a second row with 72,5 cm and 2 pieces.
The result is 6.25 metres before waste. A comma or a dot works regardless of the browser language.
Blank rows leave the total unchanged. A row with just one number or an invalid value prevents a total.
The tool asks for a missing number when leaving the row. If a write fails, the warning and retry action stay above the inputs.
This full module also leaves a copy of pending edits with the box in this tab, if session storage is available.
When the network returns, or the person opens the tool again, the tool retries against the last known revision.
An edit from another screen is never overwritten without asking. While somebody writes, the notice offers «Ver las dos». It shows
the measures that differ and the total of the saved list and of the one on this screen, and the person chooses which one stays.
Opening the list again with a draft that conflicts asks the same. To try it, open the list on a computer and on a phone with the same
account. Closing the tab or signing out clears the local copy.
Wait for the saved notice before closing the tab.
Return to the list or switch accounts to check that each person has their own draft.

This example uses [the tool’s own API](../../docs/contracts/oiksys-caja-v1.md#its-own-api-full-modules)
through the box. The workshop emulates the service in memory. GET and PUT on `/api/m/cortes/list` check
the current user and tool permission. Each save requires the revision last read and a CSRF token from the
host. A conflicting edit leaves the other list intact. Lists expire after a day without edits. Restarting the demo clears all lists.

In Administración, try moving Bruno to the team or withdrawing Mateo’s access while he has a session in a second browser. Under **Permisos → Registro de clientes**, add a client and grant **Carpintería** access to it. Check the change as Mateo. Invitations use an in-memory provider. Nothing is mailed.

For a phone on your own trusted development network, run `HOST=0.0.0.0 pnpm start:workshop` and open the development computer’s address on port 4394. Anyone who can reach the demo can become its owner. Keep it off public networks. See [the installation guide](../../docs/without-plane.md) for a real company.
