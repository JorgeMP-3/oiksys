# Administración and Mi perfil: for whoever builds it

Drawn on 30 December 2026. `administracion.html` is `src/administracion.{py,js,css}`; `perfil.html` is `src/administracion_perfil.py` and `src/administracion-perfil.{js,css}`. The screens and today's pictures are in `administracion.json`.

## Somebody leaves · `oiksys.departures.v1`

`#hugo` · `#baja` · `#sin-mirar` · `#todo-fuera`

| On the page | Where it comes from |
|---|---|
| «Falta sacar a Hugo de Plane, Slack y Contraseñas» | The programs of the departure without `finished` |
| «Sigue dentro», «Mirado en Plane hoy a las 10:20» | `checked`. Only Plane is checked; the other two say «OikSys no puede mirarlo» |
| «No se ha podido mirar» | `failed`, the first failure in a row. It is never counted as out: «Lo he visto: está fuera» is the action `confirm` |
| «Se lo quita Luis» | `responsible`. Changing it counts from the next departure |
| «Lo ha dicho Plane» or «Lo marcaste tú» | Closed by the check, or `finished` with the name |
| No «Deshacer» after taking the access away | The cut is at once, as today: his agent and his photo do not return. What closes and what does not was read before pressing, and «Devolverle el acceso» stays on the page |

## One client, and one permission · `oiksys.permisos.v1`

`#luis` · `#quitar-cliente` · `#falta-cliente` · `#permiso`

- «Todos, y cada cliente nuevo» is the scope `"*"`. When one is taken away it becomes a list, and a new client no longer arrives by itself: the page says so.
- «Por su puesto», «Más que su puesto» and «Menos que su puesto» compare the person's exception with the template of the role. An exception does not follow later changes of the role.
- Turning «Ver» off greys the rest of that program. In the contract no action implies another, so the page has to send all of them.
- «Su agente» is `mcp`: `leer` and `editar`.
- **Not drawn:** the permission of «Lo que sabemos» (`context`), and one action for some clients only.

## The programs

`#aplicaciones` · `#agentes` · `#plane-parado`

- «Integrada», «Conectada» and «Enlace» are the three words of `docs/core.md`.
- Stopping a program is `agent_program.<id>` of `oiksys.config.v1`.
- «Ajustes» goes away as a tab. «Quién administra» and «Segundo factor» are in Puestos, «Agentes conectados» is Agentes, and «Personas de fuera» is the third card of Puestos (`clientes.pueden_entrar`).

## Mi perfil

`#agente` · `#recien` · `#uno-no` · `#cortar` · `#sin-agente` · `#iniciales` · `#plane-parado`

- **Plane, for whoever has not connected their account:** «Ves tus tareas» is false. The row says «Falta conectar tu cuenta» and opens `aplicaciones.html#sin-conectar`.
- **`#plane-parado`:** the grants of the connection do not change, so the switches keep what she chose. The proposal carries `disabled: true`: a yes is 409 `program_off`, she can discard it, and its 24 hours go on. Nobody but an administrator can read who stopped it or when (`GET` of the configuration is 403), so the page says «la empresa».

### «Lo que le dejas», with everything an agent can be given today (31 December)

Sixteen lines in two groups, «Leer» and «Preparar cambios». `perfil-uso.sh` presses them.

- **Each group closes.** Closed, it is one row: its name, «3 de 6» and the programs in which something is given. It starts open when nothing in it is given, or in a window of 2200 × 900 or more, where the sixteen fit beside each other without scrolling. Otherwise closed.
- **The button, at the top of the open group: «Permitir los 5 que faltan», or «Permitir el que falta».** It gives what is written under it, one yes for each line, and is not there when nothing is missing. It never counts nor gives `mail.written-by@1`, whose line says «Se decide aparte, porque es tu correo», nor what is of a program that the company has stopped. «Deshacer» takes back only what that press gave.
- **One that is refused** (`#uno-no`) stays off, and the others stay given. It is said under the button and by its name, as it was built in #616: «No se ha podido permitir «…». Lo demás, sí.» Its line may be out of sight on a phone.
- **An answer without the mail.** With `mail.reply@1` given and `mail.written-by@1` not, the server does not offer the answer to the agent (`list()` in `app-reads.mjs`), so a line that only says that it is allowed is not true. It says «Para contestar, también tiene que poder leer tu correo». With the button this happens to everybody who presses it, because the mail goes apart.
- **Each program once,** with its mark and its things beside it. The list of a connection gives only `purpose`, and «Preparar un mensaje…» does not say of what: each line needs the name of its program, which the portal already puts in `not_allowed`.
- **The first word in the softer ink.** Ten lines start with «Preparar»: what tells them apart is what stands out. It is only the first word of `purpose`.
- **The words speak to the person,** as the rest of the page: «tus tareas», not «mis tareas» beside «tu correo». Nine change:

| Card | Today | Drawn |
|---|---|---|
| Inicio | Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó | Leer lo que te espera en Inicio y qué ha pasado con lo que te preparó |
| Search | Buscar en OikSys lo mismo que encuentro yo | Buscar en OikSys lo mismo que encuentras tú |
| `plane-tasks.mine` | Ver mis tareas abiertas con cliente, estado y fecha | Ver tus tareas abiertas con cliente, estado y fecha |
| `plane-tasks.finish` | Preparar tareas mías para darlas por terminadas | Preparar tareas tuyas para darlas por terminadas |
| `plane-tasks.handover` | Preparar tareas mías para pasarlas a otra persona | Preparar tareas tuyas para pasarlas a otra persona |
| `mail.reply` | Preparar una respuesta para que la revises antes de enviarla al remitente | Preparar la respuesta a un correo |
| `mail.write` | Preparar un correo nuevo a un contacto de un cliente o a quien te haya escrito, para que lo revises antes de enviarlo | Preparar un correo nuevo a un contacto de un cliente, o a quien te haya escrito |
| `telegram.say` | Preparar un mensaje de Telegram para alguien de la empresa, que lees antes de que salga | Preparar un mensaje de Telegram para alguien de la empresa |
| `canales.say` | Preparar un mensaje para que lo revises antes de que salga con tu nombre | Preparar un mensaje tuyo en un canal |

  That it is read before it leaves is said once, at the top of the group. **It is cheap now and not later:** the stamp of a yes is made with the words of its card, so whoever had given it has to give it again (not so in Inicio and the search, whose stamp is only their name).
- **Slack** in the drawing is Canales in the agency.
- **Two agents:** not drawn. The same two groups for each connection, those of the second one closed.

### Aplicaciones: the ones that have nothing to say today

Buzón and Telegram arrived after the drawing, and any other can: its mark, its name and a sentence, together, before the ones that open apart. The page needs no form of its own for them.

## Missing data, marked «Por construir» on the page

| What | What it would take |
|---|---|
| Luis sees in his Inicio that Contraseñas is his to take away | One item of `oiksys.work.v1` for the `responsible` of an open departure |
| A person reads why they have each permission | The same reading that the administrator has, of oneself |
| Mi perfil knows that a program is stopped | The names of the stopped programs in the session's reading of connections. Today only the agent gets them, in `disabled` |
