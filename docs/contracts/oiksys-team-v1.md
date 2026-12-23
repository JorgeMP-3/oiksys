# oiksys-team.v1 — API del módulo Equipo y Administración

Módulo `modulos/equipo/` (#205). Llega por el proxy
interno con `forward_auth` (`aud=equipo`, `member_type=team`) y el módulo vuelve a comprobar la aserción en
todo salvo `GET /api/equipo/salud`. Errores: `{"error":{"code":"…"}}`, `Cache-Control: private, no-store`.

## `GET /api/equipo/v1/personas` (E1, solo lectura)

El directorio de Plane para la pantalla Personas del panel.

- **Quién:** solo quien tiene `capabilities.manage_people === true` en `me` de
  [`oiksys.identity.v1`](oiksys-identity-v1.md), que el módulo pide en cada lectura con la misma aserción. Si no
  la tiene (o el BFF no da el campo): 403 `forbidden`. `me` con 401: 401. `me` caído o que no casa con la
  aserción (sujeto, `authorization_version`, `member_type`): 503 `identity_unavailable`.
- **De dónde:** Plane, por `nexo-people.v1` (Plane-v2@main:docs/contracts/nexo-people-v1.md)
  con el principal de servicio `oiksys-equipo`. La aserción de la persona nunca sale hacia Plane. Plane sin
  configurar, caído, que rechaza la credencial o que responde fuera de contrato (UUID, rol, estado, ids repetidos,
  un nombre con `@`), o que tarda: **424** `plane_unavailable`, sin más detalle. Es 424 y no 503 porque el proxy cambia
  todo 502/503/504 de un módulo por `module_unavailable`: el panel tiene que distinguir «Plane caído» de «Equipo caído».
- **Plazo:** el módulo contesta antes de los 5 s que lo espera el proxy (`module_proxy`): `me`, 1,5 s; Plane, 2 s
  para conectar y 3 s en total. Si no, el proxy daría `module_unavailable` y Personas se cerraría entera.
- Sin parámetros (400). Otro método: 404.

- **Clientes invitados:** se filtran **aquí, en el servidor**, con `capabilities.see_clients` de `me`
  (`personas.incluir_clientes` vigente, contrastado en cada petición). Sin él, ningún `guest` de Plane sale
  del módulo. `include_clients` dice cuál se aplicó.

```json
{"schema_version": "oiksys-team.personas.v1", "include_clients": false,
 "plane": {"people": [{"id": "<UUID de User>", "display_name": "…|null", "first_name": "…|null",
                       "last_name": "…|null", "role": "admin|member|guest|unknown", "active": true}]}}
```

La parte de OikSys la lee el panel del BFF con la sesión de quien administra: `GET /api/admin/people`
(`oiksys.people.v1` en lectura), solo `{id, display_name, role, is_guest}` por persona, sin propuestas ni banderas,
y un nombre con `@` sale vacío. 403 sin `can_manage_roles`, 400 con parámetros, 405 con otro método. Los clientes invitados, aparte y siempre (no dependen de `personas.incluir_clientes`), salen de
`GET /api/admin/clients` (`oiksys.clients.v1`, oiksys#133): `{"schema_version": "oiksys.clients.v1", "clients": [{"id", "display_name"}]}`,
con las mismas reglas de acceso, parámetros y nombres. El cruce se
hace en el navegador (`web/panel-model.js`, `peopleView` y `compare`):

| Desajuste | Cuándo |
|---|---|
| `solo_plane` | Activa en Plane y no está en OikSys |
| `solo_oiksys` | Está en OikSys y no en Plane |
| `baja_plane` | Está en OikSys y desactivada en Plane |

Solo un 424 `plane_unavailable` deja ver las personas de OikSys sin cruzar, con una línea de error (`.ox-error.is-line`) y
«Reintentar». Si OikSys no tiene a nadie, no se dice «Nadie en el directorio»: puede haber personas solo en Plane, así que
sale el error «No se ha podido consultar Plane» con «Reintentar». Cualquier otro error de cualquiera de
las dos lecturas (401, 403, identidad, esquema) cierra el bloque sin datos.

Los invitados de Plane (`guest`) ya llegan filtrados por el servidor según `include_clients`. Quien está
desactivado en Plane y no existe en OikSys no sale. «De baja en OikSys y activa en Plane» llega con las bajas
(E2), igual que invitar o desactivar en Plane, con confirmación.

## Baja integrada de OikSys y Plane

El panel confirma la baja y llama `POST /api/equipo/v1/bajas` con `{"user_id":"<UUID de OikSys>"}` antes de
pedir `desactivar` al BFF. Equipo obtiene el objetivo y la generación del vínculo del servicio de identidad del
BFF, persiste una intención y devuelve `oiksys-team.baja.v1`. No acepta del navegador ni el UUID de Plane ni la
clave. Solo una intención por persona puede tener una escritura pendiente; duplicados de esa clase dan 409. Las verificaciones y recuperaciones permanecen visibles sin impedir preparar otra baja. La baja en OikSys sigue siendo la orden del BFF.

Tras el 200 del BFF, `POST /api/equipo/v1/bajas/{id}/confirmar` con `{}` vuelve a comprobar autorización,
estado y vínculo tras bloquear la intención, en la transacción que la marca para enviar. Solo el actor que preparó la intención puede confirmarla. Si la persona está activa o el
vínculo cambió, cancela sin llamar a Plane; si el BFF no responde, falla cerrado y conserva la intención. Si
está de baja y el vínculo sigue igual, Equipo guarda `enviando` y llama a Plane con una clave única y los roles
que puede tocar el actor. El BFF no espera a Plane.

`GET /api/equipo/v1/bajas` muestra las intenciones abiertas a quien conserva `manage_people`, con el filtro de
invitados vigente. `POST .../{id}/reintentar` requiere una nueva confirmación y usa otra clave únicamente tras
un resultado definitivo o un cierre `closed`; comprueba de nuevo baja y vínculo. `POST .../{id}/cancelar`
resuelve primero con `close` una clave enviada o incierta, y cancela solo si el resultado permite hacerlo. La
recuperación de una membresía de Plane es manual. Tras una baja confirmada, Equipo conserva `verificar_bff` hasta
comprobar el estado y vínculo en el BFF; si no puede leerlo, sigue pendiente y visible al recuperar la autorización.
Si detecta reactivación o cambio de vínculo, conserva `reactivada` y Personas ofrece recuperar la membresía en Plane.
`POST .../{id}/comprobar` repite la comprobación pendiente; `POST .../{id}/recuperada` solo cierra como `resuelta` si el BFF indica
persona activa y Plane confirma que la membresía originalmente afectada está activa o no existe; no exige la generación
histórica. La ausencia definitiva informada por Plane durante la baja no crea una recuperación imposible. Ambas acciones requieren
`manage_people` y respetan `see_clients`. No hay cerrojo entre BFF y Plane: queda una ventana entre la lectura y el
POST; la comprobación posterior detecta los cambios que ya hayan ocurrido cuando se realiza. Todas las rutas exigen
aserción `aud=equipo` y vuelven a pedir
`me`; los métodos mutadores requieren la protección CSRF del proxy. Sin base o fuente de identidad, 503; sin
permiso, 403; sin persona, 404; solicitud inválida, 400; conflicto de estado, 409.

Estados `preparada`, `enviando`, `desconocida`, `no_aplicada`, `rechazada`, `verificar_bff`, `reactivada`, `hecha`, `cancelada` y `resuelta` quedan en
la base propia de Equipo. La intención y sus transiciones se auditan. Tras una respuesta incierta solo se repite
`close`, no la escritura; se reconcilian las claves inciertas al arrancar y después periódicamente. Una ausencia
o inactividad confirmada por la respuesta contractual de Plane se considera hecha; una caída o un 404 de ruta no.
El detalle y las garantías están en las fichas oiksys#424 y oiksys#434 y oiksys#435.

## Registro del panel (`oiksys.audit.v1`, oiksys#137)

`GET /api/admin/audit[?limit=N][&before=<cursor>]`, del BFF, de solo lectura: lee `role_audit`, `settings_audit`,
`role_access_audit` (`kind: "acceso"`, con `role`, `section`, `before` y `after`; `oiksys-access-v1.md`) y
`oiksys_identity_audit`. No guarda nada nuevo. Las reglas de acceso son las de
`oiksys.clients.v1`: 403 sin `can_manage_roles` y 405 con otro método. Da 400 con cualquier parámetro que no sea
`limit` (1–200, 50 por defecto) o `before` (el `next` de la página anterior), o con uno repetido.

```json
{"schema_version": "oiksys.audit.v1", "next": "1761900000000:rol:12" | null, "entries": [
  {"at": 1761900000000, "kind": "rol", "action": "role_confirmed", "actor": {"id", "display_name"}, "target": {"id", "display_name"}, "before": null, "after": "paid"},
  {"at": …, "kind": "ajuste", "action": "setting_changed", "actor": {…}, "target": null, "key": "clientes.pueden_entrar", "before": true, "after": false},
  {"at": …, "kind": "identidad", "action": "user_disabled", "actor": {…}, "target": {…}}]}
```

- Las entradas van de la más reciente a la más antigua, con `at` en milisegundos. `next` es opaco.
- El `id` de una persona es el que se auditó: en identidad, el de OikSys, aunque después se vincule con Plane.
  `display_name` es el último nombre conocido por ese id o, si no hay, por su UUID de Plane; vacío si no se conoce
  o si lleva `@`.
- Nunca salen correos, `issuer` ni `subject` del login.
- `action` de identidad: `user_disabled`, `user_active`, `identity_linked`, `identity_unlinked`, `user_created`,
  `user_created_from_plane`, `user_adopted`, `plane_linked`, `emergency_issued` y `emergency_login`. En las dos
  últimas el actor es `null`: la orden se ejecuta desde el host y no identifica a una persona; el destino es el
  administrador. El panel muestra tal cual una acción que no conoce.
