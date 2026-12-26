# Veterinaria Tres Sauces

A company that is not an agency: five invented people, eight patients and one application of their own, Citas. It has no Plane.
Run `pnpm start:clinic` at the repository root, with the pinned dependencies installed, and open <http://localhost:4395/>. It is the
real server of the portal, built in a temporary folder, with a PostgreSQL that lives in memory. It contacts nobody, and everything
goes when it stops. Keep it local: anybody who can reach it can become its owner.

| Visit | Who | Patients and visits | Clinical notes | Arrivals |
|---|---|---|---|---|
| [`/next/?rol=admin`](http://localhost:4395/next/?rol=admin) | Inés, who runs it, and Administración | All eight | Yes | Yes |
| [`/next/?rol=vet`](http://localhost:4395/next/?rol=vet) | Lara, vet | Five | Yes | No |
| [`/__entrar?quien=hugo`](http://localhost:4395/__entrar?quien=hugo) | Hugo, vet, with permissions of his own | Four | Yes | No |
| [`/next/?rol=assistant`](http://localhost:4395/next/?rol=assistant) | Alba, assistant | Three | No | No |
| [`/next/?rol=reception`](http://localhost:4395/next/?rol=reception) | Elia, reception | All eight | No | Yes |

- **The words are theirs.** The menu, the search and the forms say «Pacientes», with a paw, because `site.json` says so
  ([the vocabulary](../../docs/contracts/installation-vocabulary.md)). The logo and the colours are in `public/brand/` and `theme.css`.
- **Inicio has the visits of today**, the ones each person may see. «Ha llegado» takes one out of it for everybody. Only who
  recorded the arrival can undo it, and only while the clinic is open: nothing is kept when it stops.
- **What each one has to do** is in Inicio too, and the portal keeps it. Write something with «Nuevo pendiente» and give it to
  somebody else.
- **The page of a patient** has the last visit and the next one. The schedule, at `/citas/`, has the day and the week.
- **Each role has its own order**: Elia starts with Citas. `roles.json` says it, and who may have the application.

## The application

[One manifest](modules/appointments/oiksys-modulo.json) puts Citas in the menu, in Inicio, on the page of each patient and among the
permissions. Take the file away and start again: all of it goes, and nothing else changes. How to add one to a real company:
[one file per module](../../docs/one-file-per-module.md).

`appointments.mjs`, `book.mjs`, `appointments.es.mjs` and `public/consultation.*` are the application itself. Here it runs in the same
process as the example. In a real company it is a server of its own behind the
[identity proxy](../../docs/one-file-per-module.md#what-the-installer-reads). `server.mjs` starts the portal and writes the first
people, patients and permissions, which are in `day.mjs`. `news.json` and `capabilities.json` are empty.

Its tests are `tests/work-clinic.test.mjs`.
