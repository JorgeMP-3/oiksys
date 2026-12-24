# Permission to use each tool · extension of `oiksys.permisos.v1`

> **Status:** in force for tool identity (BFF schema 21). It extends, and does not replace,
> [`oiksys.permisos.v1`](oiksys-permisos-v1.md).

Each registered tool has an immutable BFF-assigned UUID. Use authorization is keyed by this ID, never by its name.
Granting use does not grant capabilities or client access; the owning module checks each read.

## Resolution

- The role of the team is the template. An explicit exception of the person replaces their template for that tool: `true`
  grants and `false` denies; with no exception the role decides, and with no template it is denied.
- An unknown, guest or removed person cannot use it. The shell checks its record and publication before it asks for the
  permission: an unknown or unpublished tool is denied even if an old grant remains. The identity of a tool is not reused
  for another.
- The visibility by publication level and the permission to use both apply; the menu opens no further door. Direct access
  to `/m/<nombre>/` and the bridge of the iframe check the use of that tool again.
- An unreadable row denies and does not fall back to the role. If reading the registry or the permissions fails, the call
  fails closed: the direct path answers 503 and the menu shows no tools, never with an assumed or earlier permission.
- The BFF offers the menu and the shell's guard the asynchronous function
  `PermisosStore.puedeUsarHerramienta(personaId, toolId, handle = this.db)`: `true` or `false` for a valid decision, and an
  error if it cannot resolve it. The person comes from the session authenticated on the server, never from an ID supplied by
  the browser; the shell resolves the route to a verified published tool ID before calling it.

## Administration: extension of the existing paths

Only whoever administers (`can_manage_roles`) reads and changes these permissions, from the existing screen
**Administración → Permisos**; no new screen is created. The new fields of `GET /api/admin/permisos` are additive: the rest
of the format and its existing consumers keep their rules.

```json
{
  "herramientas": [{"id": "<tool-uuid>", "nombre": "resumen-clientes", "titulo": "Resumen de clientes", "state": "published"}],
  "herramientas_roles": {"paid": {"<tool-uuid>": true}},
  "herramientas_personas": {"<uuid>": {"<tool-uuid>": false}}
}
```

The administration list comes from the persistent BFF registry and includes title, name, ID and publication state.
The serving gate checks the approved bundle link against the active publication; a manifest alone cannot establish
identity. Retired tools and unmatched legacy grants remain visible for review and removal and grant no access.

With `OIKSYS_BFF_HERRAMIENTAS=0` or absent, the BFF omits the fields of tools and the existing permissions go on working.
With the flag on, a failure to read the registry gives 503; it is not shown as an empty list. A write that includes a tool
is refused if the registry is not available, without applying the rest of the changes in part. Whoever administers can
choose a role or a person in the current screen. An absent exception means «like their role»; `false` is an explicit
withdrawal, and no row for the role means deny.

`PUT /api/admin/permisos` accepts, besides the existing changes, these variants inside `changes`:

```json
{"kind": "rol", "role": "paid", "herramienta": "<tool-uuid>", "action": "usar", "permitido": true}
{"kind": "persona", "user_id": "<uuid>", "herramienta": "<tool-uuid>", "action": "usar", "permitido": false}
```

`permitido: null` withdraws the row: for a role it denies again; for a person it returns to their role. `true` or `false` fix
the decision. The tool must be registered, the fields and the tool ID valid, and no destination repeated. The limit of
changes, the validation of Origin and CSRF, the version of the snapshot and the 409 for a conflict stay. The guard about
changes to one's own permissions or role is that of `oiksys.permisos.v1`.

The writes are authorized again inside the transaction and under the same lock as the other permissions. Each change that
takes effect is audited with the actor, the destination, the tool ID, `usar`, the previous value and the new one; the
version of `GET /api/admin/permisos` and that of the effective scope move forward with the change. A withdrawal leaves no
latent grant. The meaning of `leer`, `editar` or `borrar` does not change, and the credentials of the services are not
widened automatically.

## Preparation and going back

The migration transfers role and person grants only where correspondence has been verified; unmatched grants remain
visible and cannot authorize access. If `ejemplo` is already published, its bundle and grants are verified and linked
once; otherwise it receives an ID at first publication. Rename preserves ID and grants; retirement disables access, and
a later publication reusing the name receives a new ID and no grants. Registration failures and concurrency fail closed.

The later BFF release must include a backup, migration verification and rollback with tools disabled until a valid guard
is restored. An older image that authorizes by name must not serve tools.
