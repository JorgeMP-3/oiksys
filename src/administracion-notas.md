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
- «Ajustes» goes away as a tab. «Quién administra» and «Segundo factor» are in Puestos, «Agentes conectados» is Agentes, and «Personas de fuera» is the third card of Puestos, with two switches: «Pueden entrar» (`clientes.pueden_entrar`) and «Salen en las aplicaciones» (`personas.incluir_clientes`). In Puestos there is no «Otros ajustes» unless the installation has a setting without a place of its own.

## The company · `oiksys-company.v1`

`#empresa` · `#empresa-cambiando` · `#empresa-otra` · `src/administracion-empresa.{js,css}` · its trial, `empresa-uso.mjs`

Whoever administers writes at the left and sees at once, large, how the company is left. **The server does not change:** the same `GET`, `PUT` and `back`, and `company-model.js` and `company-state.js` as they are.

- **At the left**, the column of the other tabs: Nombre, Logotipo (over light and over dark, always the two), and the word as seven buttons in place of the list. «Otra palabra» opens one, several and «los / las», with what `nounOf` proposes.
- **Its foot never moves.** With nothing to save, what was changed last and «Volver a como estaba». With something, «Sin guardar: el nombre y la palabra.», Guardar and Descartar. On a phone, with something to save it stays in view above the bar.
- **How it is left**, in this order: the page of whoever has just been invited (it is `cuenta.html`, with its name, its logo and the two grounds), the bar of every page in light and in dark, the mail of an invitation, and the four sentences with the word. They are pictures and not pages: nothing in them is pressed, and a screen reader does not read the first one.
- **A long name** makes the letters smaller at 19 and at 35 letters (`data-largo`), and it never goes over the side.
- **A wide logo** keeps its shape: its height is the one of the place, and its width as much as it needs up to the side.
- **What it says today is kept** and goes above the big title, in one line: somebody else changed it meanwhile, the name that the entry page and the mails do not have yet (`sign_in`), a logo that does not open, and the pages that could not be written.
- **The menu of each role goes away from this page.** The bar is the same three words for everybody, the phone has the same four, and Mi perfil has no order of its own any more: only the list of Aplicaciones still follows it. What is saved stays and `PUT` sends `menus` as it came. `oiksys company` on the server still changes it.

## Mi perfil

`#agente` · `#recien` · `#uno-no` · `#cortar` · `#sin-agente` · `#sin-agente-claude` · `#sin-agente-terminal` · `#iniciales` · `#plane-parado`

- **Plane, for whoever has not connected their account:** «Ves tus tareas» is false. The row says «Falta conectar tu cuenta» and opens `aplicaciones.html#sin-conectar`.
- **`#plane-parado`:** the grants of the connection do not change, so the switches keep what she chose. The proposal carries `disabled: true`: a yes is 409 `program_off`, she can discard it, and its 24 hours go on. Nobody but an administrator can read who stopped it or when (`GET` of the configuration is 403), so the page says «la empresa».

### Whoever has no agent: first which program is theirs (31 December, at night)

«¿Qué programa usas?», and three to choose from. Nobody has to know what a connector is: what tells them apart is the name and how their window looks. Only then comes what to do, and only for that one.

| | The button | What comes under it |
|---|---|---|
| **Claude,** the application of the computer | «Descargar para Claude»: the same press downloads the file (`/api/bff/v1/agents/claude.mcpb`) and shows the three gestures | Double click on the file, «Instalar», and yes in the browser |
| **ChatGPT,** the application of the computer | «Ver los pasos» opens its guide | Only where that guide is installed |
| **The terminal** | «Ver la línea» | The line of today for Claude Code or for Codex, and «Copiar» |

- **The window that Claude shows when it installs the file is not drawn,** because nobody has seen it. The three gestures are only words.
- **One that cannot be used does not come out.** With two, each keeps its width. With only the terminal there is nothing to choose: the heading is «Conecta tu agente», and the line is already there.
- **«Ver si ya está conectado» leads to `#recien`,** «¿Qué le dejas a tu agente?». Without a yes there, Claude reads nothing, not even Inicio.
- «Conectar otro agente» opens the same choice.
- On a phone the three are read, without buttons, under «Se conecta desde el ordenador donde lo usas. Abre allí esta página».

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

## Added on the night of 31 December

### When somebody leaves: the clients that are left with nobody

`#baja-cliente` (one) · `#baja-clientes` (three). It comes out only when there is one: with none, the page is the one that Jorge accepted.

- **Which ones:** the clients that only this person sees, apart from whoever administers. The portal knows it by itself, from who sees each client. Neither appointments nor tasks: those are not known here.
- **What it says:** «Café de la Plazuela se queda sin nadie» / «Solo lo veis Hugo y tú, que administras. ¿A quién se lo das?», and the faces of the team that do not see it. With several, «Tres clientes se quedan sin nadie», and what is chosen is for all of them. More than one face can be pressed.
- **Before the press, nothing changes:** the faces are only marked. «Quitarle el acceso» does the two things, and says it: «Hugo ya no entra en OikSys, ni su agente. Café de la Plazuela lo ve Nora.»
- **Choosing is not compulsory.** Taking the access away cannot wait for that. If nobody was chosen, the same block goes on in the page of Hugo, already out, and there one press gives it at once, with «Deshacer».
- Two presses, two lines in Registro: who lost the access, and who was given the client.
- If several administer, «Solo lo ven Hugo y quien administra».

### Registro on a phone

One column: the filters in a row that moves sideways, the search, the last thing that happened with its circle at 72 px, and the days. A row has who, the sentence and the hour below: the second face or logo goes away, because the sentence names it. «Qué ha hecho cada agente», at the end.
