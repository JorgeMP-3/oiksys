# Identidad de módulos — P1

Implementación de #142 y
plan §5.
La estructura tiene registro previo en oiksys#86
y el destino independiente `oiksys-app` en oiksys#87.
**Módulos preparados; enganche al servidor y despliegue pendientes.**

## Cabecera: `oiksys.forward-auth.v1`

Caddy elimina `X-Oiksys-*` y las cabeceras de identidad externas antes de `forward_auth`.
En `/api/crm/servicio/v1/*`, el proxy interno fija `X-Oiksys-Origen-IP` con la IP directa del socket, no con una cabecera del cliente.
La subpetición GET a `/internal/auth/v1/verify` conserva la cookie, Origin y CSRF originales,
y fija `X-Oiksys-Module` según la ruta, `X-Forwarded-Method` y `X-Forwarded-Uri` al método/ruta reales.
El BFF autentica por su sesión y consulta `/nexo/me`; no autentica con la cabecera recibida.

La lista permitida inicial es **`anuncios`, `tableros`, `equipo`, `crm`, `issues`** (#205, #263, I1 de #280). El proxy asigna `anuncios` a
`/anuncios/*` y `/api/anuncios/*`, `tableros` a `/tableros/*` y `/api/tableros/*`, `equipo` a `/equipo/*` y `/api/equipo/*`, `crm` a `/crm/*` y `/api/crm/*`, e `issues` (Incidencias) a `/issues/*` y `/api/issues/*`
(también las raíces sin barra final). Elimina antes cualquier `X-Oiksys-Module` externo.
El BFF exige módulo permitido **y** ruta correspondiente antes de firmar; `aud` es ese módulo.
`verify` ignora la query que conserva la subpetición de Caddy: solo `X-Forwarded-Uri` fija
la ruta pública. `/me` sigue rechazando queries; ninguna de ellas elige sujeto o permisos.
`createIdentitySigner`/`loadIdentitySigner` aceptan políticas de configuración como
`modules: {anuncios:["team"], tableros:["team"]}`, con nombres y tipos validados, sin comodines.
Cada módulo declara los tipos de persona que admite. El BFF responde 403 a un tipo no admitido,
antes de emitir aserción o llegar al módulo. Este debe comprobar también `member_type`.
Ampliar la lista exige instalar la misma ruta en Caddy y
los peers correspondientes en el BFF; ninguna petición amplía la lista. Cada consumidor
verifica exclusivamente su propio audience.

Éxito **204**, `Cache-Control: private, no-store` y **`X-Oiksys-Identity: <JWT>`**.
Caddy copia solo esa cabecera al módulo y retira Cookie/Authorization antes del upstream.
Solo el GET con URI **original exacta** `/api/<módulo>/salud` queda exento: mayúsculas,
barras dobles, query o segmentos codificados no eluden forward-auth. La ingesta entre servicios
se trata en el listener separado.
El JWT no se devuelve al navegador ni se registra. No se habilita un bypass para tokens de lectura/MCP.

| JWT | Valor / validación |
| --- | --- |
| Cabecera protegida | `alg=RS256`, `typ=oiksys.identity.v1+jwt`, `kid` de la clave instalada. RSA de al menos 2048 bits; rechazar otro algoritmo, tipo o clave. |
| `iss`, `aud`, `sub` | `https://oiksys.example`, módulo permitido fijado por el proxy (`anuncios`, `tableros`, `equipo`, `crm` o `issues`), UUID nativo estable de la persona. El consumidor rechaza audience de otro módulo. |
| `member_type` | `team` o `client`. Until the planned transition below, `client` = invitado con rol **5 del workspace**; los otros roles nativos válidos (10, 15, 20) dan `team`. No sale del rol de proyecto ni del rol de presentación del BFF. Rol desconocido → 503. Añadido de forma aditiva dentro de v1. |
| `email`, `email_verified`, `language` | En P1: `null`, `false`, `es`. `/nexo/me` todavía no entrega perfil; no se deduce del navegador ni del dominio. |
| `authorization_version` | SHA256 hexadecimal del snapshot normalizado de persona y clientes legibles. Referencia opaca; no un permiso elegido por el cliente. |
| `iat`, `nbf`, `exp` | Segundos Unix enteros; `nbf=iat`. Desde el inicio de consulta a la fuente, duración máxima 15 s, sin tolerancia que amplíe el vencimiento. Rechazar futuro o expirado. |
| `jti` | UUID aleatorio de cada aserción. No transporta la lista de clientes ni tokens Plane/OAuth. |
| `canal`, `herramienta` | Optional and always paired: `canal: "herramienta"` and the tool UUID. They identify the tool that proposed an action and grant no permission. A client identity is accepted only for an attempt-bound recovery query, never for an apply. |
| `intento` | Optional UUID of the confirmed team action attempt, present only with `canal: "herramienta"`. It binds recovery to that unfinished attempt, independently of the original session. |

El verificador Python de Anuncios debe fijar algoritmo, issuer, audience, tipo y clave pública;
comprobar los tipos y límites temporales además de la firma. `createIdentitySigner().jwk` exporta
solo la clave pública (`kty/n/e/kid/alg/use`), para montarla aparte en el módulo. No hay discovery
elegido por el JWT. La clave privada permanente la pone quien opera la instalación, fuera del repositorio;
`loadIdentitySigner` exige archivo propio regular, privado y sin symlink. Las pruebas generan las suyas.
La rotación con solapamiento de JWK públicos sigue el runbook de rotación.

## Lectura: `oiksys.identity.v1`

`GET /internal/identity/v1/me`, por red interna autorizada, recibe `X-Oiksys-Identity` y devuelve.
Desde #164 los módulos lo piden a **`http://proxy:8081/internal/identity/v1/me`**, que llega a la ranura
activa del BFF; nunca conocen la IP de una ranura. En el listener público sigue siendo 404:

**Para `/me` basta la aserción válida (`aud` del módulo, ≤15 s) y la restricción de peers por
`isInternalRequest`; no lleva credencial de servicio adicional.** Solo revela el snapshot de la
persona de esa petición. El futuro `/clients/{id}/members` (A5), sin aserción humana, sí exige
credencial de servicio propia del módulo, limitada a su directorio; P1 no implementa esa ruta.

| Campo | P1 |
| --- | --- |
| `schema_version` | `oiksys.identity.v1` |
| `user` | `{id, member_type:"team"\|"client", email:null, email_verified:false, language:"es"}`. La política de cada módulo se aplica antes de crear este snapshot. |
| `clients` | **Deprecated** by the planned transition below; retained unchanged until retirement. Lista completa, ordenada y sin duplicados de `{id:UUID, level:"read"}`, desde los proyectos visibles de `/nexo/me`. Ningún rol de Plane se convierte en `edit/admin`. |
| `capabilities` | `{manage_people: bool, see_clients: bool}`. Añadido de forma aditiva dentro de v1 (#205, opción A; oiksys#128). `manage_people` vale lo mismo que `can_manage_roles` del BFF: propietarios y roles de `administran.roles`. Entra en el hash de `authorization_version`. Además se contrasta en cada uso con lo vigente en la base del BFF (#225): `me` la rebaja a `false` en cuanto se retira, con la misma aserción, y nunca la sube; `verify` no reutiliza una aserción cuya capacidad ya no es la vigente y emite otra. `see_clients` (#225) vale `manage_people && personas.incluir_clientes` vigente: dice si a esa persona se le pueden mandar los clientes invitados del directorio, y sigue las mismas reglas, así que cambiar el ajuste vale en la siguiente petición en los dos sentidos. Equipo lo exige para el directorio, las bajas y lo que viene de Plane; ningún módulo lo deduce de `clients` ni del rol de Plane. |
| `authorization_version` | Exactamente la del JWT. |
| `valid_until` | Fecha RFC3339 UTC igual a `exp`. |

El módulo aplica el filtro por cliente antes de leer cualquier dato; cliente ajeno/inexistente → 404.
El JSON sale del snapshot del canje original, no de un `user_id` o scope proporcionado por el módulo.
Se guarda brevemente en `identity_snapshots` de la misma base que las sesiones (Postgres desde #164,
compartida por las dos instancias del BFF); el logout o la
expiración de la sesión invalida su lectura inmediatamente. Los snapshots vencidos se borran al
entrar a estas rutas. Tras 15 s hace falta otra comprobación de sesión/fuente;
no se extiende una caché caducada por caída de Plane. No hay directorio de correo en P1.
El BFF reutiliza la misma aserción y snapshot por sesión/módulo hasta
`min(valid_until, exp)`, sin firmar otra ni ampliar el vencimiento. Las peticiones concurrentes
comparten la lectura de Plane en curso; cada uso comprueba la sesión local activa y Origin/CSRF
si corresponde. Una revocación en Plane se ve al renovar (máximo 15 s); logout es inmediato.
La caché vencida se elimina; una fuente caída después del vencimiento da 503.
El lector aditivo se sigue en Plane-v2#1468.
Los módulos no deben convertir `read` en permiso de edición por disponer de una aserción.

`401`: sesión o aserción inválida. `403`: módulo/ruta o Origin/CSRF denegados. `404`: peer no
autorizado. `400`: parámetros/formato no permitido. `405`: método distinto de GET. `503`: fuente
o estado indisponible. JSON `{"error":{"code":"…"}}`, privado/no-store y sin datos de diagnóstico.
The `verify` 403 of the `agente` audience has one distinct code, `second_factor_required` (#1544; approved for Hermes's
panel only, oiksys#977): only on Hermes's panel (`/agentes/hermes`, `/agentes/hermes/*`), only when the session
lacks the proof of the second factor that the panel asks, and only if that person holds `agente · administrar`. A request
for a page (GET or HEAD whose `Sec-Fetch-Mode` is `navigate` or whose `Accept` names `text/html`, the rule of «sin acceso»)
gets the same 403 as a small HTML page without scripts that reads «Completa el segundo factor para entrar», with
`Cache-Control: private, no-store` and its own restrictive CSP; any other request gets the usual shape,
`{"error":{"code":"second_factor_required"}}`. The proxy's `forward_auth` hands either to the browser unchanged. Every other
403 stays `forbidden`, ordinary Agentes (`/agentes/*` outside Hermes, `/api/agentes/*`) included, and `/me` never uses it.
Un 503 no se convierte en login ni elimina una sesión por decisión de estos módulos.

## Planned additive transition: BFF identity and clients

Cut 1 changes the authority without breaking v1. The existing fields and old response shape remain valid during migration; this section describes planned behavior, not a deployment. The portal record precedes this contract change.

- `member_type` retains its `team` / `client` values in the JWT and `user`. The BFF stores each person's classification, managed and audited in Administración. With `OIKSYS_BFF_MIEMBRO_LOCAL=1`, it is authoritative for module admission and the guest exclusion in `oiksys.permisos.v1`. An unclassified person is not represented as `team` or silently classified: deny team features and reject identity issuance with 403 until an administrator classifies them. A classification change applies on the next request, including existing sessions: `verify` must not reuse a stale assertion or snapshot; `/me` rejects an already issued assertion whose classification no longer matches. This overrides the 15-second reuse rule above for membership changes. Seed once from current values, compare before and after, and resolve every unexplained change before switching. The database migration is additive.
- Add optional `clientes: [{id: "cl_…", nivel: "read"}]` to `/me`. For the mapped audience application, include only active clients in [the registry](oiksys-client-registry-v1.md) for which the person has `leer` in [the panel](oiksys-permisos-v1.md); resolve grants using that contract's bridge. Unknown or archived clients are excluded, including under `*`. An empty grant gives an empty list; guests have no grants under permissions v1. Sort by ID without duplicates. `nivel` grants no edit or admin action: each destination API still checks its own action and scope. No Plane call is needed to build the list.
- Audience mapping for `clientes`: `anuncios` → `anuncios`, `crm` → `crm`, `tableros` → `tableros`. For `equipo`, `issues` and `eventos` there is no corresponding client-scoped application: in state `1` emit `clientes: []` without querying an unsupported application; in `0` and `sombra` omit the field as for all audiences. This empty list does not alter module admission or the consumer's own authorization. Other audiences have no implicit mapping and follow the same empty/omitted rule until an additive mapping is specified.
- `clients` remains unchanged: Plane project UUIDs with `level: "read"`. It is **deprecated**, not removed or reinterpreted; old consumers and the old response shape remain supported. A `cl_` is never a Plane UUID. Plane work retains the explicit `plane_user_id` link and Plane's native authorization. With both flags at `1`, an active Authentik-only person classified locally as team receives `member_type: "team"`, the granted `clientes` for a mapped audience and an empty legacy `clients`, without connecting Plane.
- `OIKSYS_BFF_MIEMBRO_LOCAL`: `0` (default) serves current classification without local shadow computation; `sombra` computes and compares local classification but serves the current result; `1` serves local classification. In `sombra`, record comparison failures and block activation; a shadow-only failure never changes the served response. In `1`, unreadable required classification data fails closed. Roll back with the flag.
- `OIKSYS_BFF_CLIENTES_PANEL`: `0` (default) omits `clientes` and does not compute it; `sombra` computes and compares it but omits it; `1` emits it alongside `clients`. In `sombra`, record computation or comparison failures and block activation; a shadow-only failure never changes the served response. In `1`, unreadable required permissions or registry data fails closed for mapped audiences. Compare using the explicit registry mapping, reporting per-person counts only for each side and for clients missing from the other, including unresolved mappings. Review and explain all differences before `1`; unexplained differences and comparison failures block switching. Roll back with the flag. Compatibility and shadow checks precede activation; no new value widens a permission.

### Consumer migration and retirement

Owners and code references are from the Plane dependency inventory; cuts are the migration order in #883, not claims of completed work. Each owner verifies old and new shapes in #887.

| Consumer | Owner | Cut / action |
| --- | --- | --- |
| Anuncios (identity reader) | Módulos | 2: move client reads to `cl_`; audit elevated-level checks separately. |
| CRM (list) | Módulos | 2: panel and registry list; retain per-action checks. |
| Tableros | Módulos | 2: migrate and verify in its own repository. |
| Shell ([client selector](../../public/shell.js#L531)) and Webs ([picker](../../public/webs.js#L112)) | Plataforma | 3: migrate selectors and Webs authorization. |
| Administración / Equipo ([picker](../../modulos/equipo/web/admin-model.js#L423)) | Plataforma | 3: use active registry clients; retain Plane member integration separately. |
| Issues (identity) | Módulos | 1D: verify compatibility and membership; inventory found no Plane-list authorization to migrate. |
| Eventos (identity) | Plataforma | 1D: verify compatibility and membership; already uses panel-scoped lists. |
| `/m/` tools and capabilities ([admission](../../src/herramientas.mjs#L125)) | Catálogo | 1D compatibility; 3 audit each capability's panel and `cl_` scope. |

Retire `clients` only after every consumer has accepted the additive shape, migrated any UUID-list use to `clientes` or its own panel-scoped registry lookup, and its owner has recorded a retirement date and confirmed the migration. Consumers with no list dependency still require compatibility verification. Removal is a separately reviewed contract change, not automatic at flag activation.

## Persona para la baja de Equipo

`GET /internal/identity/v1/people/{user_id}` es una lectura interna para Equipo, que comprueba la baja y el
vínculo antes de pedir la desactivación en Plane (ficha). Solo
acepta al peer `equipo` con una aserción vigente `aud=equipo` cuya sesión siga activa y que conserve
`manage_people`; un invitado solo se entrega con `see_clients`. El proxy transmite la aserción y determina el
peer desde la conexión directa. No acepta parámetros en la query ni otros métodos. Ante fallo de identidad o de
la base falla cerrado.

La respuesta, sin nombre ni correo, tiene `schema_version: "oiksys.identity.persona.v1"`, `user_id`, `status`
(`active` o `disabled`), `plane_user_id` y `plane_link_generation`. Los dos últimos son UUID o ambos `null`.
Un objetivo inexistente o no visible devuelve 404; una aserción inválida, 401; sin capacidad, 403. No realiza
ninguna baja ni introduce lógica de Equipo en el BFF.

## Sonda de la clave: `GET /internal/identity/v1/sonda`

Sirve para que un kit de despliegue (el de Tableros)
compruebe, sin la sesión de nadie, que el JWK publicado en las claves de los módulos es el de la clave que **el
proceso del BFF activo** tiene cargada. Responde `204` con `X-Oiksys-Identity`: una aserción firmada con esa clave
y su `kid`, con `aud=oiksys-sonda`, un `sub` y un `jti` al azar, `email` `null`, **sin `member_type` ni roles**,
`authorization_version` fijo y **5 s** de vida.

- **Solo desde dentro del contenedor del BFF** (`127.0.0.1`/`::1`, con `docker exec`). Desde cualquier otra
  dirección, el proxy y los módulos incluidos, `404`, como si no existiera. Ninguno de los dos listeners del proxy
  la reenvía (`/internal/*` da 404 en el público y el interno solo pasa `/me`). Otro método, `405`; con query, `400`.
- **No autoriza nada:** ningún módulo tiene esa audiencia (el firmante no arranca si un módulo se llama
  `oiksys-sonda`), y `/me` la rechaza con `401`. No lee sesiones, ni la base, ni Plane, ni deja rastro.
- Quien la usa la verifica con el verificador del módulo cambiando **solo** la audiencia esperada.

## Enganche opcional del BFF

`createIdentityHandler({sessions, signer, authenticate, isInternalRequest, now})` devuelve
`async (req,res) → boolean`: `true` significa respuesta atendida. `authenticate(req,res)` debe devolver
la sesión nativa comprobada (`id`, `csrf`, `user.id`, `user.projects`), reutilizando la autenticación
del BFF. `isInternalRequest(req, purpose)` debe permitir solo el peer del proxy (`proxy`) o los peers
del módulo indicado por el audience validado (`anuncios` o `tableros`); es obligatorio, sin fallback
permisivo. Un peer de otro módulo no puede canjear esa aserción. El perímetro público deniega `/internal/*`.

La PR separada de enganche prepara esa llamada antes del router público, reutilizando
`authenticated()`. **Integration status (checked on 15-11-2026):** that PR is oiksys-app#158, merged on 29-10 as
`f2cd8e5a`; the wait for r1047 is over. `f2cd8e5a` is an ancestor of `ce96a87b`, the BFF source live on `bff-b` since
15-11 (record). The integration is
enabled in production: the BFF slot switch (`deploy/bff/cambiar-ranura.sh`) runs `deploy/bff/barrera-identidad.sh`,
which refuses a BFF that would start with `OIKSYS_IDENTITY_MODULES` absent or empty and checks that it signs for the
expected modules. The exact production values of `OIKSYS_IDENTITY_MODULES` and `OIKSYS_IDENTITY_PEERS` were not read
for this note. For the cut 1 flags above, the map in `oiksys` (`MAPA.md`, 11-11) records the BFF as
authority for identity and clients in `sombra` only (oiksys-app#883). **Sin módulos configurados, no se crea el handler ni su tabla de snapshots,
no se abre ninguna clave de identidad ni se habilitan esas rutas.** El login, sesión, roles
y rutas existentes conservan su comportamiento.

Al habilitar se exigen todas estas entradas, sin valores de peers o clave por defecto:

| Configuración | Contenido |
| --- | --- |
| `OIKSYS_IDENTITY_MODULES` | JSON de políticas: `{"anuncios":["team"],"tableros":["team"],"equipo":["team"],"crm":["team"],"issues":["team"]}`. Ausente, vacío o `{}` desactiva la integración. |
| `OIKSYS_IDENTITY_KEY_FILE`, `OIKSYS_IDENTITY_KID` | Ruta a clave RSA privada externa y su identificador; los módulos reciben únicamente el JWK público correspondiente. |
| `OIKSYS_IDENTITY_PEERS` | JSON con exactamente `proxy` y los módulos habilitados, cada uno con lista no vacía de IPs concretas o nombres de contenedor (`proxy`, `anuncios-a`, `anuncios-b`…). Sin CIDR, comodines, URLs ni IP de escucha. |

Los peers se comprueban contra `socket.remoteAddress`, normalizando IPv4 mapeada e IPv6;
una IP normalizada o un nombre no puede pertenecer a más de un propósito (proxy o módulo).
`X-Forwarded-For`, Host y otras cabeceras no conceden confianza. **Única excepción (#164):**
`X-Oiksys-Peer`, que solo pone el listener interno del proxy tras borrar la entrante, se cree solo si
el socket es un peer `proxy`; entonces la lista del módulo se aplica a esa IP. Con otro socket se
ignora y decide el socket. Los nombres se resuelven con el DNS de Docker y una caché de 5 s; una ranura
parada no resuelve y es normal, pero si nada coincide y algún nombre no resuelve, la respuesta es 503:
nunca se permite por un fallo de resolución. Datos incompletos o inválidos impiden arrancar con identidad habilitada.
La clave privada se carga al iniciar y permanece fuera de logs, navegador y repositorio.

No activar este proxy contra un BFF que todavía carezca del enganche. Una sola instancia BFF/SQLite en P1;
el bloqueo compartido y las dos instancias llegan con P2 (#164). El protocolo de ranuras del proxy es
`oiksys.module-deploy.v1`.

## Transporte del BFF hacia Plane MCP

Con el portal y el MCP en máquinas distintas, el BFF llega al MCP por la red privada.
`OAuthClient` conserva la autoridad interna fija **`http://plane-mcp:8000`** y su allowlist
de rutas; MCP exige **`Host: plane-mcp:8000`** en sus lectores internos y no acepta
`X-Forwarded-Host` como sustituto. Ese transporte debe conectar con ese destino
preservando ese Host, sin destinos elegidos por el navegador, redirecciones ni fallback público.
El issuer, resource y callbacks OAuth públicos permanecen iguales. Instalarlo es parte
del despliegue de cada instalación.

The MCP principal is the OikSys person in `sub`; a Plane UUID is never an MCP principal. See [oiksys.mcp-person.v1](oiksys-mcp-person-v1.md).

## Full module audiences (B2)

When `OIKSYS_BFF_HERRAMIENTAS_B2=1`, the proxy checks `/api/m/<nombre>/*` with the BFF, except the exact URI `GET /api/m/<nombre>/salud`. The BFF resolves the active published B2 and checks the same publication level and panel grant on its immutable UUID as `/m/<nombre>/` before issuing `aud: herramienta:<uuid>`. Guests receive 403, a missing publication or grant 404, and unreadable permissions or registry 503. Mutating requests use the ordinary origin and CSRF checks. The audience must be configured in `OIKSYS_IDENTITY_B2_PEERS`, a JSON object mapping each UUID to its own array of peer IPs or names; an unconfigured audience is denied. Peers cannot overlap other purposes.

For this audience, `/internal/identity/v1/me` returns the normal snapshot with `clients: []` and `clientes` always present. For `alcance: cliente`, `clientes` is the sorted, deduplicated active OikSys client IDs granted `leer` in the manifest's `clientes_de` application; the BFF reads the panel and client registry regardless of `OIKSYS_BFF_CLIENTES_PANEL`. For `persona` or `herramienta`, `clientes` is empty. An unreadable manifest, registry or panel is 503. The BFF takes the application from the published manifest, never the request.

## Personal-token assertions (additive)

With `OIKSYS_BFF_TOKEN_PERSONAL=1`, a team person's read through
`/api/kit/v1/capacidades/<id>/<version>` may carry an assertion with the additional claim
`canal: "token_personal"`. Its snapshot is bound to the personal token, never to a browser session. Its expiry is
at most 15 seconds and never after the personal token expires. `/internal/identity/v1/me` rechecks the token and the
person on every call, so revocation, expiry or disabling the person invalidates an already issued assertion.
`clients` is empty; `clientes` comes from the panel and registry for the audience. Owners continue to enforce their
own permissions. This exception does not admit tokens at any other route. See
`oiksys.personal-token.v1`.
Creation and use require both local membership and panel client modes to be `1`; otherwise they return
`503 token_no_disponible` and existing token-bound assertions cannot resolve. Activation also requires each catalogue
owner to authorize using `clientes`.

`bff.my-pieces` needs the viewer's Plane session, which a personal token does not carry. Its kit broker returns
`503 plane_session_required`; the shell-session route remains available.
