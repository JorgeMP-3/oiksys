# The clients and the people from a list: `oiksys.lists.v1`

Whoever installs a company writes its clients and its people in two files, reads what would happen and says yes once.
There is no page and no route for it: only the operator of the server does it, with
[`oiksys fill` and `oiksys invite`](../install.md#fill-the-company-from-a-list). It works for a company of any age.

## The two files

One row for each client or person, and the first line names the columns, in any order. Capitals and accents in those
names do not count. A cell that is empty is «nothing», never a zero.

| File | Column | What it takes |
|---|---|---|
| Clients | `Cliente` | The name. 1 to 200 characters, and no vertical bar <code>&#124;</code> |
| | `Contacto`, `Teléfono`, `Correo` | Optional. Whom to call there. With a telephone or an address there has to be a name |
| | `Proyecto de Plane` | Optional. The address of its project, as the browser shows it in Plane, or only its identifier. All the addresses of a list are of one Plane and one workspace |
| People | `Nombre` | 1 to 150 characters |
| | `Correo` | The address they will sign in with |
| | `Puesto` | **Equipo**, or **Invitado** where there is no Plane, by the name that the role has in the company |
| | `Clientes` | Optional. Names of clients separated by a vertical bar, or `todos` |

- **What a spreadsheet writes is accepted as it comes:** semicolons, commas or tabs, with or without quotes, and in UTF-8 or in
  the letters of Windows. Nobody has to know which. Up to 1 MB and 1,000 rows each.
- `Clientes` names a client by its exact name. **If that name is in the list of clients that comes with it, that line says which client
  it is,** by its project of Plane if it has one, also when another client of OikSys has the same name. If that client is archived, or
  is not linked with that project, the line of the person is refused. A name that is in no line is the client of OikSys with that
  name, and the plan says so. If it looks like a line that is another client, it is refused.
- **A client with a vertical bar in its name is not two.** A new one is refused. One that OikSys already has cannot be written in
  `Clientes`: whoever writes «Pan | Vino» gets an error that says so, and not the clients «Pan» and «Vino».
- **A role that administers does not come out of a list,** whatever it is called: `Equipo` is refused too if the company
  has made it one. Administración gives the rest.
- `todos` is every client, also the ones that come later. Empty is what the role gives, which in a new company is none.

## What it promises

- **First it only says.** Each line is created, is already there, or is wrong, with the name of the file, its line and its word.
- **While one line is wrong, nothing can be saved.** Nobody has to know which half went in.
- **The yes is for what was read.** It goes back with a mark of the whole plan, and the portal makes the plan again with
  the people, roles and permissions locked. If a name, a role or a permission has changed in between, also something else that
  the role gives to whoever is new, it keeps nothing, says what would happen now and ends. The file is read once: what is
  changed in it later does not count.
- **All or nothing.** One transaction. If the answer is lost, repeating the order is safe.
- **Twice is the same as once.** A client is the one with that exact name, and a person the one with that address. New
  rows are added. Nothing is taken away, and nobody who is there gets less or more, except by a new link (below): the difference
  is said, for whoever administers to decide.
- **A project of Plane says which client it is,** whatever it is called in OikSys, because it is of one client for ever. A new client
  comes already linked to it, and the plan says with which address. One that is there without that project is not linked from a list:
  the difference is said. A project that an agent of the company already has is refused, because the agent would get a client that
  nobody gave it.
- **Somebody can already have that project by itself in their permissions, or their role.** With the link it is that client, which each
  one opens or not by the clients that they have. The plan names those people and roles before the yes.
- **Two that look the same are not both created.** A client whose name differs from another only in a capital, an accent, a
  hyphen, a dot or a letter of another alphabet is refused, with the one it looks like. Two people may have the same name:
  the line says so before the yes.
- **Somebody whose access was taken away does not get it back.** Whoever was only prepared, or whose invitation was
  cancelled, can come in again from a list, with the line corrected, and the plan says so.
- **Nobody is written to.** Each person is created with their role and clients, and their invitation stays
  [`prepared`](oiksys-invitaciones-v1.md#invitations). `oiksys invite` says to whom it would write and asks for their number. It
  writes only to those who were read and are still waiting at that moment, and says if they have become fewer.
- The mail names the company and nobody, because it is the server that sends it.

## What stays

- The clients, their contact on [their card](oiksys-client-card-v1.md), the people, their invitation and, for each one with
  clients, the permission `clientes · leer` of [`oiksys.permisos.v1`](oiksys-permisos-v1.md). They are as if Administración had made
  them, and are changed there.
- In [the log](oiksys-team-v1.md) of Administración, one `list_loaded` with when and how many, and the usual line of each
  change. Its author is `bff:list`, which the page names as whoever has the server. **Who that was the server does not know:**
  it is whoever has its key.
- **Neither the files nor their names stay in OikSys.** No name, address or telephone goes to a log of the server: if it
  fails, it says a code.

## The list that a Plane writes

`oiksys list-from-plane ADDRESS FILE` writes the list of clients from the projects of a Plane, one row for each, with its address.
Whoever installs takes away the rows that are not clients and loads it like any other.

- It asks for a personal key of Plane, which goes in a header to that address and nowhere else. Where the terminal cannot hide it, it
  ends without asking. The key is not kept, and it does not follow a Plane that sends to another place. It only reads
  `GET /api/v1/workspaces/<workspace>/projects/`.
- It gives the projects that whoever made the key sees, up to 2,000, without the archived ones. Read in the source of Plane 1.5.1.
- The file is only for its owner, and is never written over another. A name that a spreadsheet would run, such as one that
  begins with `=`, has a space before it, which the load takes away.

## Inside

`deploy/server/oiksys` hands the two files to `deploy/server/fill.mjs`, inside the portal that is open, by its input in JSON:
`{"action": "fill" | "invite", "owner", "files"?, "email"?, "yes"?}`. `files` has `clients` and `people`, each one
`{"name", "data"}` in base64. The answer is `{"text", "code", "question"?, "answers"?, "yes"?}`: what to print, how to end and, if
there is something to ask, what counts as a yes and what has to come back in `yes`. The lock of the installation is let go
while somebody reads, so a nightly copy does not wait. If another operation has begun when they answer, nothing is done.

Whoever goes back to a release before migration 67 keeps everything that was loaded. That release says that whoever is only
prepared has no account to come in, and cannot write to them. They can be invited again after the next update.
