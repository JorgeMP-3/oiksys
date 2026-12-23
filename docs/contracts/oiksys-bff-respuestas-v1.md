# Respuestas versionadas del BFF para el catálogo

Estas operaciones conservan las rutas, los controles de sesión y servicio, los estados y los campos de sus contratos
existentes. La única adición en sus respuestas de éxito es `schema_version`; dentro de v1 los consumidores ignoran los
campos que no conocen. Las respuestas de error no cambian.

| Operación | `schema_version` | Resto de la respuesta | Acceso |
|---|---|---|---|
| `GET /api/admin/identities` | `oiksys.identidades.v1` | `identities` | Sesión, `can_manage_roles` |
| `GET /api/admin/mfa` | `oiksys.mfa.v1` | `required_people` | Sesión, `can_manage_roles` |
| `GET /api/admin/roles` | `oiksys.roles.v1` | `users` | Sesión, `can_manage_roles` |
| `GET /api/admin/invitations` | `oiksys.invitaciones.v1` | `invitations` | Sesión, `can_manage_roles` |
| `POST /api/admin/client-registry` | `oiksys.client-registry.cliente.v1` | Objeto `Cliente` de [`oiksys.client-registry.v1`](oiksys-client-registry-v1.md) | Sesión, `can_manage_roles`, Origin y CSRF |
| `PATCH /api/admin/client-registry/{id}` | `oiksys.client-registry.cliente.v1` | Objeto `Cliente` del registro | Sesión, `can_manage_roles`, Origin y CSRF |
| `PUT /internal/jev/v1/estado` | `oiksys.jev-recibo.v1` | `recibido_en` | Peer del proxy y credencial con alcance `jev: productor` |

Las listas de identidades, MFA, roles e invitaciones son administrativas y pueden contener datos de personas: no son
capacidades del equipo. El registro audita sus escrituras; el estado de Jev es telemetría que se sustituye, no una
modificación de ajustes. El detalle de parámetros, errores y cuerpos está en `openapi/bff.v1.json`,
[`oiksys-invitaciones.v1`](oiksys-invitaciones-v1.md), [`oiksys.identity.v1`](oiksys-identity-v1.md) y
[`oiksys.jev-lectura.v1`](oiksys-jev-lectura-v1.md).

Las escrituras de identidades, MFA, roles e invitaciones no se etiquetan aún como capacidades: pueden producir efectos
en IAM, y algunas también en Plane o el correo, que la ficha de `oiksys-capacidades.v1` todavía no puede describir con
fidelidad. Sus respuestas conservan la forma actual. El descubrimiento de capacidades sigue pendiente de
decisión (§10 del contrato); el menú de herramientas, de #749.
La guarda que usa el relé para consultar el acceso a una herramienta es un control de acceso, no una lectura para ella.
