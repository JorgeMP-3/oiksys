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

`#agente` · `#cortar` · `#sin-agente` · `#iniciales` · `#plane-parado`

- **Plane, for whoever has not connected their account:** «Ves tus tareas» is false. The row says «Falta conectar tu cuenta» and opens `aplicaciones.html#sin-conectar`.
- **`#plane-parado`:** the grants of the connection do not change, so the switches keep what she chose. The proposal carries `disabled: true`: a yes is 409 `program_off`, she can discard it, and its 24 hours go on. Nobody but an administrator can read who stopped it or when (`GET` of the configuration is 403), so the page says «la empresa».

## Missing data, marked «Por construir» on the page

| What | What it would take |
|---|---|
| Luis sees in his Inicio that Contraseñas is his to take away | One item of `oiksys.work.v1` for the `responsible` of an open departure |
| A person reads why they have each permission | The same reading that the administrator has, of oneself |
| Mi perfil knows that a program is stopped | The names of the stopped programs in the session's reading of connections. Today only the agent gets them, in `disabled` |
