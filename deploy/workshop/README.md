# Taller Veta

A fictional carpentry workshop with a cutting calculator and its own client directory. Run `pnpm install --frozen-lockfile` once at the repository root, then `pnpm start:workshop`. Open <http://localhost:4394/>. This builds the workshop in a temporary directory, independent of the agency build. Set `PORT` to change the port. Stop with Ctrl+C to discard the database.

The browser starts as the owner. Use these links to change accounts. The guest and the unclassified account cannot see the team menu, tools or clients.

| Visit | What to check | Desktop | Phone |
|---|---|---|---|
| [Lucía Roble](http://localhost:4394/__entrar?quien=dueno) | Owner, to-dos, all three clients, Administración and Lista de cortes | [Light](../../docs/images/workshop-owner-desktop-light.png) · [Dark](../../docs/images/workshop-owner-desktop-dark.png) | [Light](../../docs/images/workshop-owner-phone-light.png) · [Dark](../../docs/images/workshop-owner-phone-dark.png) |
| [Mateo Lino](http://localhost:4394/__entrar?quien=empleado) | Carpenter, one to-do, Librería Papel de Río and Lista de cortes | [Light](../../docs/images/workshop-employee-desktop-light.png) · [Dark](../../docs/images/workshop-employee-desktop-dark.png) | [Light](../../docs/images/workshop-employee-phone-light.png) · [Dark](../../docs/images/workshop-employee-phone-dark.png) |
| [Clara Prado](http://localhost:4394/__entrar?quien=invitado) | Guest greeting and sign-out | [Light](../../docs/images/workshop-guest-desktop-light.png) · [Dark](../../docs/images/workshop-guest-desktop-dark.png) | [Light](../../docs/images/workshop-guest-phone-light.png) · [Dark](../../docs/images/workshop-guest-phone-dark.png) |
| [Administración](http://localhost:4394/equipo/) | Owner only, after signing in as Lucía | [Light](../../docs/images/workshop-admin-desktop-light.png) · [Dark](../../docs/images/workshop-admin-desktop-dark.png) | [Light](../../docs/images/workshop-admin-phone-light.png) · [Dark](../../docs/images/workshop-admin-phone-dark.png) |
| [Bruno Olmo](http://localhost:4394/__entrar?quien=pendiente) | Unclassified until the owner changes his membership | | |

The short links are `/next/?rol=admin`, `?rol=carpentry`, `?rol=client` and `?rol=pendiente`.

The workshop has no Plane, so what there is to do is in OikSys. In Inicio, press «Nuevo pendiente», choose Librería Papel de Río and
give it to Mateo. Sign in as Mateo in another browser and finish it. Lucía is told in «Avisos», where she can reopen it.

To capture these views again, run `OIKSYS_WORKSHOP_SCREENSHOTS=/tmp/workshop-pictures node --test --test-name-pattern=workshop tools/start.test.mjs` at the repository root.

In Lista de cortes, enter the length of one piece in centimetres and the number of pieces. Six pieces of 80 cm take 4.8 metres before waste. In Administración, try moving Bruno to the team or withdrawing Mateo’s access while he has a session in a second browser. Under **Permisos → Registro de clientes**, add a client and grant **Carpintería** access to it. Check the change as Mateo. Invitations use an in-memory provider. Nothing is mailed.

For a phone on your own trusted development network, run `HOST=0.0.0.0 pnpm start:workshop` and open the development computer’s address on port 4394. Anyone who can reach the demo can become its owner. Keep it off public networks. See [the installation guide](../../docs/without-plane.md) for a real company.
