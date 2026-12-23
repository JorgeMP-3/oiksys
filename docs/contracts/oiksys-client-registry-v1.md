# Registro de clientes: `oiksys.client-registry.v1`

**In production** (registry live since the start-up of #261, closed; see the record runbook) · corte C0a del frente Módulos (#261,
#252). Decisión del 31-10:
`oiksys` → `decisiones/2026-10-31-mapa-objetivo.md` §4.

> Cada cliente tiene un identificador propio de OikSys, con un vínculo explícito y versionado al proyecto de
> Plane. El UUID del proyecto de Plane deja de ser el ID de cliente.

**Nombre.** `oiksys.clients.v1` ya existe y es otra cosa: la lista de las *personas* invitadas de tipo cliente
para el panel (`GET /api/admin/clients`, #205). Este contrato es el registro de los *clientes* (las empresas)
y por eso se llama `oiksys.client-registry.v1`. No se renombra el anterior.

## Dueño: el BFF

El registro vive en la base `bff` del Postgres de OikSys y lo sirve el BFF. Por qué:

- El BFF ya es dueño de la persona, su rol y sus vínculos, también el de Plane (MAPA). El vínculo
  cliente ↔ proyecto de Plane es de la misma clase.
- El contrato de permisos del frente Plataforma (#251) da
  permisos «por aplicación, cliente y acción» y es del BFF: el permiso y el cliente al que apunta se comprueban
  en la misma base y la misma transacción.
- No es lógica de módulo: el registro solo dice **qué clientes existen y con qué proyecto de Plane se
  corresponden**. Las cuentas de Meta, los concesionarios del CRM o las pizarras siguen en su módulo, apuntando
  a este ID.

Los módulos y el MCP **leen** el registro; nadie más escribe en él. Lo edita quien administra, desde el panel.

## El ID

```text
cl_7m2k9d4q8x1v5b3n6r0t2w8y4c
```

- `cl_` seguido de **26 caracteres** del alfabeto base32 de Crockford en minúsculas
  (`0-9a-hjkmnp-tv-z`), que salen de 128 bits aleatorios. Expresión: `^cl_[0-9a-hjkmnp-tv-z]{26}$`.
- **Opaco:** no lleva fecha, orden, nombre ni nada derivado de Plane. Nadie lo interpreta ni lo construye.
- **Estable:** no cambia nunca, tampoco si cambian el nombre o el proyecto de Plane.
- **Nunca reutilizado:** un cliente no se borra; se archiva. Su ID sigue resolviendo.
- El prefijo hace imposible confundirlo con un UUID de Plane, en una ruta, un log o una columna. Un consumidor
  que reciba un UUID donde espera este ID lo rechaza (400), y al revés.

## Un cliente

```json
{
  "id": "cl_7m2k9d4q8x1v5b3n6r0t2w8y4c",
  "name": "Concesionario Ejemplo",
  "state": "active",
  "version": 3,
  "plane": { "project_id": "0f8e…-uuid", "link_version": 2, "linked_at": "2026-10-31T12:00:00Z" },
  "plane_history": ["0f8e…-uuid", "5a1c…-uuid"],
  "created_at": "2026-10-31T11:00:00Z",
  "updated_at": "2026-10-31T12:00:00Z"
}
```

| Campo | Significado |
|---|---|
| `name` | Nombre visible, 1–200 caracteres, sin `@`. No tiene que ser único |
| `state` | `active` o `archived`. Un cliente archivado se sigue listando y resolviendo; los módulos deciden qué muestran |
| `version` | Empieza en 1 y sube en cada `PATCH` que cambia algo (nombre, estado o vínculo). Sirve para no pisar ediciones (409) |
| `plane` | El vínculo **vigente** con un proyecto de Plane, o `null` si no tiene |
| `plane.link_version` | Cuenta los cambios del vínculo de este cliente: vincular, desvincular o cambiar de proyecto. Empieza en 1 con el primer vínculo; un cliente que nunca se vinculó no tiene `plane` |
| `plane_history` | Todos los proyectos de Plane que este cliente ha tenido alguna vez, también el vigente, ordenados. Con la regla de la propiedad (abajo), cada uno es **solo** de este cliente para siempre |

### El vínculo con Plane

- **Cero o un proyecto vigente por cliente.** Un cliente sin proyecto de Plane es válido (un cliente que solo
  está en el CRM, o uno cuyo proyecto aún no existe). Lo que depende de Plane (encargos, A10) no lo verá.
- **Un cliente con dos proyectos de Plane no cabe en v1.** Se elige cuál es el suyo y el otro, si es de verdad
  otro cliente, se da de alta aparte. Si hiciera falta más de un proyecto vigente por cliente, se añadirá
  `plane_projects[]` de forma aditiva; `plane` seguiría siendo el principal.
- **Historial:** cada cambio del vínculo deja una fila con `link_version`, el proyecto (o `null` al
  desvincular), desde cuándo, hasta cuándo, quién lo hizo y el motivo. No se borra nunca.

### La propiedad de un proyecto es para siempre

Hoy los módulos guardan los datos de un cliente bajo el UUID de su proyecto de Plane (Anuncios, con los datos de
Analysis), e `oiksys.identity.v1` autoriza por ese UUID. Si un proyecto pudiera pasar de un cliente A a otro B, los
datos que ya tiene un módulo bajo ese UUID quedarían colgando de A en el módulo y de B en el registro, y una persona
con acceso al proyecto en Plane vería los de A como si fueran de B. Para que eso no pueda pasar:

- **Invariante:** un proyecto de Plane que se ha vinculado alguna vez a un cliente **es de ese cliente para
  siempre**. Nunca se vincula a otro, aunque ya no sea su vínculo vigente y aunque el cliente esté archivado.
  Intentarlo da 409 `plane_project_taken` con el `client_id` dueño. `plane_history` lo publica.
- **Lo que sí se puede:**
  - Cambiar el proyecto de un cliente (de P a P2). El cliente conserva su ID, y P sigue siendo suyo. Los datos que
    un módulo tenga bajo P siguen siendo de ese cliente; nada se traslada ni se mezcla.
  - Desvincular un cliente (`null`). P sigue siendo suyo.
  - Volver a vincular P al mismo cliente.
- **Un vínculo equivocado** (P se vinculó a A y era de B) no se corrige desde el panel: es una operación reservada
  a quien opera la instalación. Antes se comprueba, en cada módulo, que no tiene datos de P a nombre de A, o se
  decide qué hacer con ellos con copia previa. El registro marca la fila del vínculo como `voided` (no la borra), y
  solo entonces P queda libre. v1 no ofrece esta operación por API.
- **Los módulos atan sus datos al ID una vez:** cuando un módulo asocia sus datos de P a un cliente (en Anuncios,
  `oiksys_client_id`), esa asociación no cambia nunca por un cambio del registro. El módulo nunca reasigna por su
  cuenta. Si el registro y el módulo no coinciden (con el invariante, solo puede pasar por un error), se hacen dos
  cosas:
  - **En cada lectura, fallo cerrado.** Antes de servir un cliente atado, el módulo comprueba con su copia del
    registro que el proyecto de su clave sigue siendo de ese ID. Si el registro dice otro dueño, o no conoce el
    proyecto, lo relee una vez. Si sigue sin cuadrar, deniega (404, y no lo lista) y lo registra. Si no tiene
    registro configurado, o su copia tiene más de 5 minutos y no puede releerla, responde 503 para los clientes
    atados. Un cliente aún sin atar se sirve como antes.
  - **Al sincronizar:** su orden de sincronización detecta el desajuste, lo dice, no escribe nada y sale con error.

  Se arregla a mano, con copia y comparación.
- **Caché:** quien guarda una copia del registro la relee pasado un minuto y no la usa con más de 5 minutos.
  Con el invariante, una copia vieja nunca asigna un proyecto a otro cliente: como mucho no conoce un vínculo
  nuevo. Entonces se relee una vez antes de denegar, y si sigue sin conocerlo, ese proyecto no se resuelve (fallo
  cerrado).

## Lectura de los servicios: módulos y MCP

`GET /internal/client-registry/v1/clients`, solo por el **listener interno** del proxy
(`http://proxy:8081/internal/client-registry/v1/clients`); en el público es 404, como todo `/internal/*`. La
autenticación es la misma que la API de servicio de [`oiksys.permisos.v1`](oiksys-permisos-v1.md) (#255):

- el BFF solo atiende la conexión que llega del peer `proxy` (`OIKSYS_IDENTITY_PEERS`). La IP de un módulo no basta;
- y con `Authorization: Bearer <credencial del servicio>`: **una credencial por servicio**, la misma que usa para
  `oiksys.permisos.v1`. El BFF solo guarda su SHA-256, en el fichero de servicios de permisos
  (`OIKSYS_PERMISOS_SERVICES_FILE`), y este contrato le añade una clave opcional por servicio:
  `"client_registry": "read"`. Sin esa clave, el servicio recibe 403 `registry_forbidden`. Sin ese fichero, la ruta
  no existe (404). Las credenciales las pone quien opera la instalación;
- el proxy borra cualquier `X-Oiksys-*` que llegue de fuera y conserva `Authorization` solo en el listener interno.
  Una cabecera de peer o de identidad suplantada no autoriza nada: decide el socket del proxy más la credencial.

**Quién la recibe:** `anuncios`, `crm` y `mcp` (`tableros`, cuando la necesite). **El MCP** está en su propia máquina
y llega al listener interno por la red privada, igual que el gateway. El proxy admite `/internal/client-registry/*` y
`/internal/permisos/*` solo desde la IP de esa máquina (la misma regla de `remote_ip` que la ingesta), y el BFF exige
además su credencial. Habilitarlo es un despliegue de la instalación.

**Alcance:** el registro entero (decenas de filas: ID, nombre, estado y proyectos de Plane, sin datos de
negocio), también los clientes archivados. **No es un permiso.** Que un servicio conozca un cliente no le permite
enseñárselo a nadie. Antes de mostrar a una persona un cliente, su nombre o sus datos, el servicio comprueba con
`oiksys.permisos.v1` (`comprobar` o `personas`) que esa persona tiene `leer` sobre ese cliente en esa aplicación
(y, para el MCP, también en `mcp`). Si no, se comporta como si el cliente no existiera.

Solo `GET` y sin parámetros (400 con cualquiera; 405 con otro método). Errores: 401 `invalid_service`, 403
`registry_forbidden`, 404 (peer que no es el proxy o API sin configurar), 503 (base caída). JSON
`{"error":{"code":"…"}}`, `Cache-Control: private, no-store`.

```json
{
  "schema_version": "oiksys.client-registry.v1",
  "revision": 41,
  "clients": [ "Cliente", "…" ]
}
```

`revision` es un contador de todo el registro que sube con cualquier cambio: un servicio que guarda una copia
la refresca solo si cambió. Orden por `id`. No hay paginación en v1.

## Puente de permisos en el tiempo 1 (UUID ↔ `cl_`)

`oiksys.permisos.v1` nombra hoy a los clientes por el UUID de su proyecto de Plane, e `oiksys.identity.v1` también.
El CRM los nombra por `cl_` desde el primer día. Hasta que permisos e identidad pasen al ID propio (tiempo 2), el
BFF hace de puente, porque es dueño de los dos contratos y los resuelve en la misma base. **Este cambio es de
`oiksys.permisos.v1`**: lo implementa el frente Plataforma y aquí se fija la regla.

- **`cliente` de `GET /internal/permisos/v1/comprobar` acepta los dos tipos** (aditivo): un UUID de Plane, como
  hoy, o un `cl_…`.
- **Primero, lo que se pregunta.** Un `cl_…` que no existe en el registro se **deniega ya**, antes de mirar el
  alcance: tampoco lo concede `"*"`. Un UUID de Plane huérfano (no es de ningún cliente) sí se evalúa, igual que
  hoy, y `"*"` lo concede. Es la compatibilidad elegida con lo que ya hace `oiksys.permisos.v1`.
- **Después, cada elemento se reduce a una clave canónica,** tanto el que se pregunta como los de la lista guardada:
  - un `cl_…` que existe en el registro → ese mismo ID;
  - un UUID que está en el `plane_history` de un cliente → el ID de ese cliente (por el invariante, como mucho uno);
  - un UUID que no es de ningún cliente → `plane:<uuid>`, que solo coincide consigo mismo;
  - un `cl_…` de la lista que no existe → no coincide con nada.
- **Permitido** si el alcance es `"*"` o si la clave canónica de lo preguntado está entre las de la lista. Todo lo
  demás se deniega. En particular:
  - **a client without a Plane project** is permitted by `"*"` or by a list containing its `cl_`;
  - **un UUID que no es de ningún cliente** nunca permite un `cl_…`, ni al revés;
  - **dos clientes distintos** nunca comparten clave, así que un permiso sobre A nunca abre B;
  - **tras un cambio de proyecto** (de P a P2), una lista que nombraba P sigue dando acceso al mismo cliente, y a
    nadie más.
- **Implementación de referencia:** `clientAllowed(scope, asked, registry)` en `src/clientes.mjs`, con sus pruebas
  en `tests/clientes.test.mjs`. El puente de `oiksys.permisos.v1` la usa tal cual o reproduce sus pruebas.
- `GET /internal/permisos/v1/personas/<id>` sigue dando las listas tal como están guardadas. Un servicio que las
  use sin `comprobar` las reduce con la misma regla y el registro, y si no puede (registro caído), deniega.
- La resolución lee el registro en la misma transacción que los permisos. Si no puede, 503: nunca permite por un
  fallo.
- Pruebas que debe tener el puente (en la PR de Plataforma): denegación por defecto; pertenencia cruzada (permiso
  sobre A, pregunta por B, en las cuatro combinaciones UUID y `cl_`); cliente sin vínculo; UUID huérfano; cambio de
  proyecto P → P2; y `cl_` inexistente, **también con `"*"`**.

**`oiksys.identity.v1` no cambia en el tiempo 1.** Sus `clients` siguen siendo los UUID que dice Plane. Un módulo
que trabaja por `cl_` no deduce permisos de esa lista: pregunta a `oiksys.permisos.v1`, como pide #255 a toda API.

## Panel de administración

Con la sesión de quien administra (`can_manage_roles`), como el resto de `/api/admin/*`. 403 si no administra;
las escrituras van con `Origin` y `X-CSRF-Token`.

| Ruta | Qué hace |
|---|---|
| `GET /api/admin/client-registry` | La misma respuesta que la lectura de servicio |
| `POST /api/admin/client-registry` | Alta. Cuerpo `{name, plane_project_id?, reason?}`. 201 con el cliente y `schema_version: "oiksys.client-registry.cliente.v1"` |
| `PATCH /api/admin/client-registry/{id}` | Cambio. Cuerpo `{version, name?, state?, plane_project_id?, reason?}`; `plane_project_id: null` desvincula. 200 con el cliente y `schema_version: "oiksys.client-registry.cliente.v1"` |
| `GET /api/admin/client-registry/{id}/plane-links` | Historial del vínculo, del más reciente al más antiguo |

```json
{ "schema_version": "oiksys.client-registry.links.v1", "client_id": "cl_…", "links": [
  { "link_version": 2, "project_id": "uuid", "from": "…", "to": null, "actor": {"id", "display_name"}, "reason": "…" },
  { "link_version": 1, "project_id": "uuid", "from": "…", "to": "…", "actor": {…}, "reason": null } ] }
```

Los errores son `{"error": {"code": "…"}}`, más los campos que se indican.

| Respuesta | Cuándo |
|---|---|
| 400 `invalid_client` | Nombre vacío, largo o con `@`; estado desconocido; `plane_project_id` que no es UUID; campo desconocido; `PATCH` sin cambios |
| 404 `not_found` | El ID no existe (o no tiene la forma de un ID de cliente) |
| 409 `version_conflict` (con `version`) | Alguien cambió el cliente después de la lectura. Se relee; nunca se pisa |
| 409 `plane_project_taken` (con `client_id`) | Ese proyecto es, o ha sido alguna vez, de otro cliente (ver «La propiedad de un proyecto es para siempre») |

`reason` es texto libre opcional (hasta 500 caracteres) que va al historial.

Cada cambio entra en el registro del panel (`oiksys.audit.v1`), de forma aditiva, con `kind: "cliente"` y
`action` en `client_created`, `client_renamed`, `client_archived`, `client_restored`, `plane_linked`,
`plane_unlinked`.

El BFF no comprueba contra Plane que el proyecto exista: el UUID lo elige quien administra. Comprobarlo con la
API de Plane es una mejora posterior, aditiva.

## Alta inicial

Los clientes que ya tiene Anuncios (hoy siete, con `clients.id` = UUID del proyecto de Plane) se dan de alta con
`src/sembrar-clientes.mjs` (dentro de la ranura del BFF): lee por la entrada estándar una lista `[{plane_project_id, name}]` (sacada de la base `anuncios`
con una consulta de solo lectura), con modo ensayo por defecto. Es idempotente: si ese proyecto ya es de un cliente
(en su `plane_history`), no crea otro y avisa si el nombre difiere. Lo ejecuta quien opera la instalación, con el despliegue del BFF.

## Migración de los consumidores

El ID entra en dos tiempos, sin reescribir nunca las claves de los datos que vienen de Analysis.

**Tiempo 1 (este corte).**

- **Anuncios:**
  - una migración que solo añade `clients.oiksys_client_id` (único, puede ser nulo);
  - una orden que lo rellena desde el registro: busca la clave interna (el UUID con el que llegaron los datos) en
    el `plane_history` de cada cliente. Ata los datos al cliente **una vez**: nunca sobrescribe un valor distinto,
    y si algo no cuadra lo dice, no escribe nada y sale con error;
  - `oiksys-ads.v1` solo añade: `GET /clients` lleva `oiksys_id`, y las rutas `/clients/{client_id}/…` aceptan
    también el ID de OikSys. **Las dos formas se resuelven a la clave interna antes de comprobar la autorización**,
    y la comprobación se hace siempre sobre la clave interna. Un `cl_…` que no está en la base da 404, como un
    cliente que no se ve;
  - con base de datos, cada lectura de un cliente atado se confirma con el registro, como dice «La propiedad de un
    proyecto es para siempre». Se configura con `ANUNCIOS_REGISTRO_URL` y `ANUNCIOS_REGISTRO_CREDENCIAL` (un
    fichero con la credencial de servicio). Sin ellas, un cliente atado da 503;
  - `id` sigue siendo el UUID de Plane hasta v2. La clave interna de `clients` y sus claves ajenas **no cambian**:
    se quedan como clave interna opaca.
- **CRM (C0b):** guarda el ID de OikSys como clave del cliente desde el primer día. Lee el registro con su
  credencial de servicio y comprueba cada permiso por `cl_` con el puente de `oiksys.permisos.v1`.
- **Tableros:** puede seguir con el UUID; pasa a `oiksys_id` cuando quiera, sin cambio de contrato.

**Orden entre frentes:** el registro (este contrato) entra antes que el puente, y el puente (Plataforma) antes de
que el CRM sirva datos a personas. Mientras falte el puente, el CRM solo sirve a lectores de servicio (Anuncios),
y Anuncios aplica antes su propia comprobación de la persona.

**Tiempo 2 (cortes posteriores, cada uno con su PR).**

- `oiksys.permisos.v1` guarda las listas por ID de OikSys (una migración las traduce con `plane_history`), y
  `oiksys.identity.v1` da sus clientes por este ID (frente Plataforma).
- La ingesta de Anuncios (`oiksys-ads-ingesta.v1`) resuelve el cliente por el registro, o el gateway manda el
  ID de OikSys, de forma aditiva.
- Con eso, Anuncios deja de usar el UUID de Plane como ID: `oiksys_client_id` pasa a obligatorio en otra
  migración, y `oiksys-ads.v2` sirve el ID de OikSys en `id`. El UUID queda solo en el vínculo.

## Fuera de v1

Más de un proyecto de Plane vigente por cliente; anular un vínculo equivocado por API; comprobar el proyecto contra la API de Plane; fusionar clientes;
cualquier dato de negocio del cliente (cuentas, contactos, contratos), que es de cada módulo.
