# `oiksys.permisos.v1`: permisos de cada persona por aplicación, cliente y acción

Del BFF (oiksys-app#255). Decisión: `oiksys` → `decisiones/2026-10-31-mapa-objetivo.md` §3. Lo
consultan el MCP de OikSys y cada módulo; **cada API de destino vuelve a comprobar el permiso** con este contrato:
que el proxy o el MCP lo hayan mirado no basta.

`oiksys.access.v1` no cambia: sigue siendo el acceso de cada rol a las secciones que sirve el BFF. Quién administra
tampoco sale de aquí: sigue siendo `can_manage_roles` (Ajustes → «Quién administra»).

## Modelo

Un permiso es **aplicación × acción → alcance de clientes**.

- **Aplicación**: un catálogo fijo en el BFF (`src/permisos.mjs`). Añadir una es aditivo dentro de v1.

  | id | Qué gobierna | Por cliente |
  |---|---|---|
  | `plane` | El trabajo de diseño en Plane (proyectos, encargos, adjuntos) | sí |
  | `anuncios` | El módulo Anuncios | sí |
  | `crm` | El módulo CRM | sí |
  | `tableros` | El módulo Tableros | sí |
  | `mcp` | Lo que el **agente** de la persona puede hacer a través del MCP | no |

  El MCP no tiene áreas propias: actúa sobre las aplicaciones de arriba. Lo que un agente puede hacer en la app
  `P` es lo que su persona puede en `P` **y** en `mcp`. Así, quitar `mcp · editar` deja al agente en lectura sin
  tocar lo que la persona hace en la web. El consentimiento que la persona da a cada agente sigue siendo del MCP
  y solo puede estrechar esto, nunca ampliarlo.
- **Acción**: `leer`, `editar` o `borrar`. Se dan por separado y **ninguna implica otra**.
- **Alcance**: `"*"` (todos los clientes) o una lista de IDs de cliente, ordenada y sin repetir (máximo 500).
  `[]` es «nada» y vale en cualquier aplicación. Una aplicación que no es por cliente (`mcp`) solo admite `"*"`
  (sí) o `[]` (no). A per-client list accepts OikSys registry IDs (`cl_` in canonical lowercase) and legacy Plane
  project UUIDs, including both aliases for the same client. Existing stored lists are not rewritten. Administración's
  registry picker saves `cl_` for newly selected clients. This is additive within `oiksys.permisos.v1`: the JSON shape
  and UUID behavior remain unchanged; no schema migration is needed.

### Rol como plantilla, excepciones por persona

- **Plantilla de rol**: para cada rol del equipo (los de `content/roles.json` salvo `client`), un alcance por
  aplicación y acción. **Sin fila, nada**: la plantilla de fábrica está vacía.
- **Excepción de persona**: para una persona del equipo, un alcance que **sustituye** al de su rol en esa
  aplicación y acción. Dar es una excepción con más clientes (o `"*"`); quitar, una con menos o con `[]`.
  Una excepción fija ese alcance: si después cambia la plantilla, la excepción no la sigue.

### Resolución

Para «¿puede la persona X hacer A sobre el cliente C en la app P?»:

1. X no está en el BFF, está dada de baja en el login propio o es invitada (cliente de Plane) → **no**. Los
   invitados no reciben permisos de este contrato en v1; lo que ven sigue saliendo de `oiksys.identity.v1`.
2. Hay excepción de X para (P, A) → decide ella. Una excepción que existe pero no se entiende (alcance ilegible)
   **deniega**: nunca se cae a la plantilla del rol. El panel la ve en `invalid` y la repara al guardar ese destino.
3. Si no, la plantilla del rol vigente de X para (P, A) → decide ella. Sin rol, no hay plantilla.
4. Si no, **no**.

«Decide» quiere decir: sí si el alcance es `"*"` o contiene C. Sin cliente (pregunta por la app entera o app que no
es por cliente), sí solo si el alcance es `"*"`. C puede ser un UUID de proyecto de Plane o un ID de cliente `cl_`:
lo resuelve el puente de abajo.

### Puente del tiempo 1: UUID de Plane y `cl_` (oiksys-app#297)

Stored lists and the client passed to `comprobar` accept either a Plane project UUID or a `cl_` from the
[client registry](oiksys-client-registry-v1.md) (#272). The registry bridge applies these rules:

- Primero lo preguntado: un `cl_` que no existe en el registro **deniega**, también con `"*"`.
- Después, lo preguntado y cada elemento de la lista se reducen a una clave canónica: un `cl_` es él mismo; un UUID
  que está en el `plane_history` de un cliente es el `cl_` de ese cliente; un UUID que no es de nadie es
  `plane:<uuid>` y solo coincide consigo mismo, como antes del registro.
- A valid but unknown stored `cl_` matches nothing and does not make the whole scope invalid or cause 503. An
  unlinked registry client can be granted individually by its `cl_`. `comprobar` retains the legacy behavior for
  archived clients and orphan Plane UUIDs, including with `"*"`; the `clientes` list returns active clients only.
- Sí si el alcance es `"*"` o la clave de C está entre las de la lista. Así, un permiso sobre un cliente vale por
  cualquiera de sus nombres (su `cl_`, su proyecto vigente o uno anterior), nunca abre otro cliente.
- El registro se lee en la misma transacción que los permisos; si no se puede, 503 y nunca se permite.

`personas/<id>` no cambia: da las listas tal como se guardan. Un servicio que decida con ellas sin `comprobar`
las reduce con la misma regla, o deniega.

## API de administración

Solo con `can_manage_roles` (si no, 403). Mismo patrón que `oiksys.access.v1`.

`GET /api/admin/permisos` (sin parámetros; con ellos, 400):

```json
{"schema_version": "oiksys.permisos.v1", "version": 4,
 "apps": [{"id": "anuncios", "label": "Anuncios", "por_cliente": true}, …],
 "actions": ["leer", "editar", "borrar"],
 "roles": [{"id": "paid", "label": "Paid"}, …],
 "templates": {"paid": {"anuncios": {"leer": "*", "editar": ["<uuid>"]}}, …},
 "exceptions": {"<user_id>": {"anuncios": {"borrar": []}}},
 "invalid": [{"user_id": "<id>", "app": "crm", "action": "leer"}]}
```

`PUT /api/admin/permisos` con Origin y CSRF: `{"version": 4, "changes": [...]}`, de 1 a 200 cambios sin repetir
destino. Cada cambio es uno de:

```json
{"kind": "rol", "role": "paid", "app": "anuncios", "action": "editar", "clients": "*"}
{"kind": "persona", "user_id": "<id>", "app": "anuncios", "action": "borrar", "clients": []}
```

`"clients": null` borra la fila: en un rol, vuelve a «nada»; en una persona, vuelve a su plantilla.

| Respuesta | Cuándo |
|---|---|
| 200 `{"version"}` | Guardado. Vale en la siguiente consulta de cada servicio |
| 400 `invalid_permissions` | App, acción o rol desconocidos (o `client`), persona que no existe o es invitada, alcance mal formado, lista en app que no es por cliente, cambios vacíos o repetidos. «Existe» es estar en el equipo (`identities`, no invitada) **o** estar vinculada a Plane en el login propio, activa, con su id de OikSys igual a su UUID de Plane y sin haber entrado todavía (`oiksys_users` sin fila en `identities`; quien los tiene distintos, 400): la siembra de M2 le deja así sus excepciones por adelantado (#328). No le valen hasta que entra como equipo; si entra por primera vez como invitada, sale como cliente y el BFF borra esas excepciones, con su línea en la auditoría (`actor_id` `bff:alta-invitada`). La comprobación de persona es solo para conceder: **retirar** (`clients: null`) se acepta para cualquier `user_id` bien formado |
| 403 `forbidden` | Quien escribe ya no administra: rol, sesión y ancla OIDC se comprueban otra vez dentro de la transacción |
| 403 `own_permissions` | Quien escribe toca sus propias excepciones, o un rol que no es `admin` toca su propia plantilla. Un propietario sí puede. Nadie se da permisos a sí mismo |
| 409 `version_conflict` | Otro cambio entró antes; trae la `version` actual |

Todo va en una transacción bajo el bloqueo `bff.ajustes`. Cada cambio efectivo deja una fila en
`permisos_audit`, que no se puede modificar ni borrar, y sale en el registro (`oiksys.audit.v1`, `kind: "permiso"`,
`action: "permission_changed"`, con `scope` (`rol` o `persona`), `role` o `target`, `app`, `operation`,
`before` y `after`). La `version` cuenta esas filas.

## API de consulta para servicios

Solo por el **listener interno del proxy** (`http://proxy:8081`, que la reenvía a la ranura activa del BFF); en el
público es 404, como todo `/internal/*`. Sin sesión de navegador:

- el BFF solo la atiende si la conexión viene del peer `proxy` de `OIKSYS_IDENTITY_PEERS`;
- y con `Authorization: Bearer <credencial del servicio>`. Cada servicio (`mcp`, `anuncios`…) tiene la suya y una
  lista de apps sobre las que puede preguntar. Una app fuera de su lista es 403. El BFF solo guarda el SHA-256 de
  cada credencial, en un fichero externo (`OIKSYS_PERMISOS_SERVICES_FILE`, privado, regular y sin symlink):

  ```json
  {"mcp": {"token_sha256": "<hex>", "apps": ["*"]}, "anuncios": {"token_sha256": "<hex>", "apps": ["anuncios"]}}
  ```

  Sin ese fichero, la API de servicio no existe (404). Las credenciales las pone quien opera la instalación; las pruebas generan las suyas.
  El mismo fichero lleva, por entrada, los alcances de otros contratos: `client_registry: "read"`
  (`oiksys.client-registry.v1`), `scopes: ["identidad:resolve"]` (el resolutor Plane→persona) y
  `directorio: "read"` ([`oiksys.directorio.v1`](oiksys-directorio-v1.md)). Ninguno se deduce de `apps`.

`GET /internal/permisos/v1/personas/<user_id>`: los permisos efectivos de X, solo lo concedido y solo de las apps
del servicio. `<user_id>` es el `sub` de `oiksys.identity.v1`.

```json
{"schema_version": "oiksys.permisos.v1", "user_id": "<id>", "member_type": "team", "role": "paid",
 "permisos": {"anuncios": {"leer": "*", "editar": ["<uuid>"]}, "mcp": {"leer": "*"}}}
```

`GET /internal/permisos/v1/comprobar?persona=<id>&app=<app>&accion=<acción>[&cliente=<id>]`, donde `cliente` es un
UUID de proyecto de Plane o un ID `cl_` (en minúsculas, como lo da el registro):

```json
{"schema_version": "oiksys.permisos.v1", "permitido": true, "fuente": "rol"}
```

`GET /internal/permisos/v1/clientes?persona=<id>&app=<app>&accion=<acción>` (oiksys-app#662, #663 y tableros#36): los
clientes que X puede `leer` (o `editar`, o `borrar`) en una app por cliente, para pintar listas y muros sin una llamada
por cliente. Los tres parámetros son obligatorios y no admite otros (tampoco `cliente`); en una app que no es por
cliente (`mcp`), 400.

```json
{"schema_version": "oiksys.permisos.v1", "user_id": "<id>", "app": "crm", "accion": "leer", "todos": false,
 "clientes": ["cl_…"], "registro_version": 41, "permisos_version": 7}
```

- **Reducción:** la del puente de abajo, con el registro leído **en la misma transacción** que los permisos. Cada
  elemento del alcance se lleva a su clave canónica y solo salen los `cl_` de clientes **activos** del registro
  (`state: "active"`), ordenados y sin repetir. Un UUID que no es de ningún cliente no sale, ni un `cl_` que no existe,
  ni un cliente archivado.
- **`todos: true`** cuando el alcance es `"*"`. Aun así, `clientes` trae la lista resuelta: los clientes activos del
  registro en esa `registro_version`, y solo ellos (no «también los que no tienen ID»). `"*"` es la misma regla que en
  `comprobar`: sí a todo cliente con `cl_` en el registro.
- **`registro_version`** es la `revision` del registro (`oiksys.client-registry.v1`), y **`permisos_version`** la
  versión del **alcance efectivo**: las filas de `permisos_cambios` (migración 15). Son las fotos con las que se redujo,
  para que un modo sombra no las mezcle: **con el mismo par, la misma lista**. `permisos_version` sube, en la misma
  transacción y la escriba quien la escriba (triggers de la base), con todo lo que cambia el alcance de alguien:
  plantillas de rol y excepciones (`permisos_rol`, `permisos_persona`), asignación de rol (`role_assignments`) y estado
  de la persona (alta o paso a invitada en `identities`; alta, baja o vínculo de Plane en `oiksys_users`). Lo que no lo
  cambia (volver a entrar, cambiar de nombre, confirmar el mismo rol) no la sube. **No es la `version` del panel**
  (`GET /api/admin/permisos`, para el 409): son contadores distintos y no se comparan. Queda fuera la lista fija de
  propietarios, que es configuración y solo cambia con un despliegue.
- Una persona desconocida, dada de baja o invitada da 200 con `todos: false` y `clientes: []`.
- `comprobar` sigue siendo **la puerta** en cada lectura de un cliente: `clientes` sirve para listas y muros, no
  autoriza abrir uno.

`fuente` es `persona`, `rol` o `ninguna`. Una persona desconocida, dada de baja o invitada da 200 con
`permitido: false` y, en `personas`, `permisos: {}` (`member_type` es `client` para un invitado y `null` para las
otras dos). Un servicio sin ninguna app autorizada recibe 403 `app_forbidden` también en `personas`.

Las tres respuestas llevan `ETag` (hash del cuerpo) y `Cache-Control: private, no-cache`. Con `If-None-Match`
igual, 304 sin cuerpo. Un servicio puede guardar una respuesta **15 s como mucho** (lo mismo que una aserción de
identidad) y revalidarla después con el ETag; nunca la usa vencida si el BFF no responde: entonces deniega. Lo mismo con una respuesta de forma inesperada: deniega.

Errores: 400 `invalid_request` (parámetro que falta, sobra o está mal), 401 `invalid_service` (sin credencial o no
coincide), 403 `app_forbidden` (también en `clientes`, con una app fuera de la lista del servicio), 404 (peer que no es el proxy, o API sin configurar), 405 (no es GET), 503
(base o registro de clientes caídos). JSON `{"error":{"code":"…"}}`, sin diagnóstico.

## Migración y vuelta atrás

La migración 8 solo añade `permisos_rol`, `permisos_persona` y `permisos_audit`; la columna `clients` solo
admite `"*"` o una lista JSON. El binario nuevo exige el esquema 8;
el anterior (mínimo 7) sigue aceptando la base. La migración 15 solo añade `permisos_cambios` (de solo añadir, sin datos de
personas) y sus triggers; el binario con `clientes` exige el esquema 15 y el anterior (mínimo 14) sigue aceptando la
base, y sus escrituras también suben la versión, porque la suben los triggers. Volver a un binario anterior conserva los datos pero apaga la API:
los servicios que la consulten reciben 404 y, como deniegan por defecto, no dejan hacer nada que dependa de ella.

## Puente temporal de identidad del MCP

Mientras el agente se autentica en Plane, el MCP resuelve su UUID de Plane al ID de persona mediante
`GET /internal/identity/v1/plane/<uuid>`, por el listener interno y con Bearer de servicio y alcance
`identidad:resolve` independiente (`scopes: ["identidad:resolve"]`; `apps: ["*"]` no lo concede). El BFF
responde `{"schema_version":"oiksys.plane-persona.v1","user_id":"<uuid>","generation":"<uuid>"}` solo si
la persona y el vínculo de Plane están activos. La generación cambia al retirar o cambiar el
vínculo; 404 si no existe, 401 `invalid_service` por credencial, 403 `scope_forbidden` por alcance, 503 ante fallo. La caché del MCP no supera 15 s y
una respuesta vencida no autoriza ante fallo. Este puente se retira cuando el agente se autentique por IAM y
el BFF resuelva `(iss, sub)`; no modifica `oiksys.access.v1` ni la forma de `oiksys.permisos.v1`.

## Team tool use

Each approved tool has an immutable BFF-assigned UUID. Role grants and person exceptions use that ID; the role is the
template and a person exception overrides it. Unmatched legacy grants stay visible but grant nothing. Only a reviewed,
verified correspondence can link legacy grants to an ID. The owner module still checks its own data permissions.

With tools enabled, `GET /api/admin/permisos` returns `herramientas` with title, name, ID and state, and the existing
`herramientas_roles` and `herramientas_personas` maps keyed by ID. The `PUT` field `herramienta` accepts the ID;
`true` grants, `false` denies and `null` removes the row. Unpublished and orphan grants can only be removed. An orphan
uses an opaque `legacy:` key solely for removal; it never authorizes access. The existing version, transaction,
self-permission guard and audit apply. With tools disabled the fields are omitted; a registry failure returns 503.

The gate resolves the active bundle against the BFF registry, then calls
`PermisosStore.puedeUsarHerramienta(personaId, toolId, handle)`. Retirement denies access, renaming preserves the ID,
and reusing a name creates a new identity without grants. The publication kit verifies every approved bundle link on
activation and rollback. Migration 21 retains unmatched grants separately. The later BFF release requires a backup,
migration verification and rollback with tools off until an ID-aware guard is restored. See
oiksys#470.

The Plane-to-person bridge remains available for legacy Plane OAuth connections until their migration is complete. New MCP connections use the OikSys person in their verified assertion and the separately scoped [oiksys.mcp-person.v1](oiksys-mcp-person-v1.md) reader.

## Agent subjects (F57)

The additive agent interface keeps `schema_version: "oiksys.permisos.v1"`. The `agente` app is not client-scoped;
its actions are `usar`, `contexto`, `crear` and `administrar`, without implication between them. Admin GET includes
`app_actions: {"agente": [...]}`; apps absent from that map use `actions`. Role templates and person exceptions apply
normally. An action from another app is invalid.

Agent subjects are registered by the `agente` service with `PUT /internal/permisos/v1/agentes/<agent_id>` and body
`{"name": "...", "state": "active|paused|deleted"}`. IDs are `ag_` followed by 20 lowercase base32 characters.
Deletion removes the subject's grants with audit records in the same locked transaction and a deleted ID cannot be reused.
Admin GET includes `agents` and `agent_grants`. Admin PUT accepts `kind: "agente"`, `agent_id`, `app`, `action` and
`clients`, with the existing version and authorization rules. Only `leer` on `plane`, `anuncios`, `crm` and `tableros`
is enabled; `editar` and `borrar` return `agent_action_not_enabled`.

Services can read `GET /internal/permisos/v1/agentes/<agent_id>` filtered to their apps. `comprobar` accepts exactly
one of `persona` and `agente`; an active agent is checked against its own grants and the same client registry bridge.
Unknown, deleted and paused agents deny. Agent grant audit rows have scope `agente`.
