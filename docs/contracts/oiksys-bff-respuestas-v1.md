# Versioned answers of the BFF for the catalogue

These operations keep the paths, the checks of session and service, the statuses and the fields of their existing
contracts. The only addition to their successful answers is `schema_version`; within v1, consumers ignore the fields
they do not know. Error answers do not change.

| Operation | `schema_version` | Rest of the answer | Access |
|---|---|---|---|
| `GET /api/admin/identities` | `oiksys.identidades.v1` | `identities` | Session, `can_manage_roles` |
| `GET /api/admin/mfa` | `oiksys.mfa.v1` | `required_people` | Session, `can_manage_roles` |
| `GET /api/admin/roles` | `oiksys.roles.v1` | `users` | Session, `can_manage_roles` |
| `GET /api/admin/invitations` | `oiksys.invitaciones.v1` | `invitations` | Session, `can_manage_roles` |
| `POST /api/admin/client-registry` | `oiksys.client-registry.cliente.v1` | The client object of [`oiksys.client-registry.v1`](oiksys-client-registry-v1.md) | Session, `can_manage_roles`, Origin and CSRF |
| `PATCH /api/admin/client-registry/{id}` | `oiksys.client-registry.cliente.v1` | The client object of the registry | Session, `can_manage_roles`, Origin and CSRF |
| `PUT /internal/jev/v1/estado` | `oiksys.jev-recibo.v1` | `recibido_en` | The proxy as peer and a credential with the scope `jev: productor` |

The lists of identities, MFA, roles and invitations are administrative and may hold personal data: they are not
capabilities of the team. The registry audits its writes; the state of Jev is telemetry that is replaced, not a change
of settings. Parameters, errors and bodies are in the OpenAPI document of the BFF,
[`oiksys-invitaciones.v1`](oiksys-invitaciones-v1.md), [`oiksys.identity.v1`](oiksys-identity-v1.md) and
[`oiksys.jev-lectura.v1`](oiksys-jev-lectura-v1.md).

The writes of identities, MFA, roles and invitations are not labelled as capabilities yet: they may have effects on the
login, and some also on Plane or the mail, which the description of `oiksys-capacidades.v1` cannot state faithfully yet.
Their answers keep today's shape. The discovery of capabilities is still to be decided; the menu of tools comes from
#749. The guard the relay uses to ask about the access to a tool is an access check, not a read for the tool.
