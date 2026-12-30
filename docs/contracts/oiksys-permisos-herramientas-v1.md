# Permission to use each tool: extension of `oiksys.permisos.v1`

Who may open each tool of the team. It adds to [`oiksys.permisos.v1`](oiksys-permisos-v1.md) and changes nothing of it.
**Being able to use a tool gives no data:** the API that answers each read checks the person's permission.

The portal gives each registered tool a UUID that never changes. The permission is kept by that ID, never by the name:
renaming a tool keeps its permissions, and a tool that later takes the name of a retired one starts with none.

## Who may use it

1. The person is active and of the team. A guest never.
2. The tool is registered and published, with the same files that were registered.
3. Its publication level lets them in: `general`, or `grupo` with their role. `personal` is never served.
4. The panel grants it: the person's own exception decides, `true` or `false`; without one, their role; without either,
   no.

The menu, `/m/<nombre>/` and each request of the open tool ([`oiksys-caja.v1`](oiksys-caja-v1.md)) check all four again.
A permission that cannot be read is not a yes or a no of the role: the request fails with 503.

## Administration: `/api/admin/permisos`

Only whoever administers (`can_manage_roles`), in Administración. With `OIKSYS_BFF_HERRAMIENTAS=1`, `GET` also carries:

```json
{
  "herramientas": [{"id": "<tool-uuid>", "nombre": "resumen-clientes", "titulo": "Resumen de clientes", "state": "published"}],
  "herramientas_no_publicadas": [],
  "herramientas_roles": {"paid": {"<tool-uuid>": true}},
  "herramientas_personas": {"<person-uuid>": {"<tool-uuid>": false}}
}
```

- `state` is `published`, `unpublished`, `retired` or `orphan`. `orphan` is a permission kept by name from before tools
  had an ID, with an `id` that starts with `legacy:`. Only `published` opens anything; the rest are shown so that they
  can be removed.
- `herramientas_no_publicadas` lists the IDs that have permissions and are not published.
- Without the flag these fields are absent. If the tools cannot be read, the whole answer is 503, not an empty list.

`PUT` accepts these changes among its `changes`:

```json
{"kind": "rol", "role": "paid", "herramienta": "<tool-uuid>", "action": "usar", "permitido": true}
{"kind": "persona", "user_id": "<person-uuid>", "herramienta": "<tool-uuid>", "action": "usar", "permitido": false}
```

`permitido: null` removes the row: the role goes back to no, the person to what their role says. `true` and `false` need
a published tool. If the tools are off, 503 `herramientas_no_disponibles` and none of the changes is applied. The version,
the 409, the limit of changes, Origin and CSRF, and the owner restriction on administrators' permissions are those of
`oiksys.permisos.v1`, and so is the log, which keeps the tool's ID with the previous value and the new one.

Publishing a tool that has been [handed in](oiksys-handed-in-v1.md#publishing-it) writes the same rows and the same log, for
the roles of its manifest: all of them the first time, and afterwards only the ones that begin to have it. [Withdrawing it](oiksys-handed-in-v1.md#withdrawing-it) writes none:
they stay as they were, cannot be changed meanwhile, and count again when it is published again.
