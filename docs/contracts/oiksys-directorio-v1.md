# `oiksys.directorio.v1`: a quién le llega el correo de un módulo (A5b)

> **Implemented in the BFF and deployed** (status checked on 15-11-2026). Code: oiksys-app#451 (merge `708e1e57`,
> `src/directorio.mjs`), for oiksys-app#446. It went to production on 03-11 inside the shell and BFF image `c400729`,
> with schema 12 (record), and `708e1e57`
> is an ancestor of `ce96a87b`, the BFF source live since 15-11. That record leaves two things outside it: the Ads
> peers in `OIKSYS_BFF_SERVICE_PEERS` and `OIKSYS_IDENTITY_PLANE_PEERS` go with the proxy kit (oiksys-app#463, followed
> in #422), and an address only exists after an own login with `email_verified: true`. Neither was re-checked for this
> note. Propuesto en oiksys-app#266/#307. Al final, dos decisiones ya tomadas (el origen del correo y el rol 10).

Anuncios necesita saber, para cada cliente, **a qué personas mandar el resumen y a qué dirección**. Hoy lo decide
Analysis, en `analysis_digest_delivery.recipients`, con:
- los miembros activos del proyecto con rol 15 o 20, sin bots y con correo;
- sin los que tienen denegada la vista de Analysis en ese proyecto;
- solo con la membresía activa en el workspace.

En OikSys, la identidad la da el login y los permisos, el panel (MAPA). Por eso **el destinatario es quien tiene
`anuncios · leer` sobre ese cliente en `oiksys.permisos.v1`**. El correo sale solo del login propio (decisión 1),
nunca de Plane. La persona se identifica siempre por `(iss, sub)` o por su ID de OikSys, **nunca por el correo**.

## Lectura para servicios

El transporte es el mismo que el de la API de servicio de `oiksys.permisos.v1`:
- el listener interno del proxy (`http://proxy:8081`), con el peer `proxy` comprobado. En el proxy, la ruta
  `/internal/directorio/v1/*` va en `@bff_services`, con el mismo filtro de IP directa que `permisos` y el registro
  de clientes (las ranuras de CRM, `OIKSYS_MCP_IP` y `OIKSYS_BFF_SERVICE_PEERS`), solo `GET`/`HEAD` y sin cookies;
- `Authorization: Bearer` con la credencial de servicio de `anuncios` que ya está en `OIKSYS_PERMISOS_SERVICES_FILE`;
- además, el servicio necesita un **alcance propio, `directorio:read`**, que se da servicio a servicio, como
  `client_registry:read` en #272. Se escribe de la misma forma:
  `{"anuncios": {…, "client_registry": "read", "directorio": "read"}}`. Tener `apps: ["*"]` no lo da: el MCP no lo
  tiene por defecto. Sin él, 403 con su propio código, `scope_forbidden`, distinto de `app_forbidden`. La clave solo
  admite `"read"`; otro valor invalida el fichero, como cualquier entrada mal formada. La lee `parseServices`
  (`src/permisos.mjs`); `parseRegistryServices` la ignora.
- y, como en `permisos`, la app pedida tiene que estar en su `apps`; si no, 403 `app_forbidden`.

No hace falta credencial nueva, solo el alcance. La entrada `anuncios` que instala el kit 1 del muro (#432) ya lo
lleva: `{"token_sha256": …, "apps": ["anuncios", "plane"], "client_registry": "read", "directorio": "read",
"scopes": ["identidad:resolve"]}`. Un BFF anterior a este contrato acepta esa misma entrada y no hace nada con la
clave nueva.

`GET /internal/directorio/v1/destinatarios?app=anuncios&accion=leer`

```json
{"schema_version": "oiksys.directorio.v1", "app": "anuncios", "accion": "leer",
 "personas": [{"user_id": "<sub de identity.v1>", "display_name": "…|null",
               "email": "persona@empresa.example", "clientes": "*" | ["<ID de cliente de permisos.v1>", …]}],
 "sin_correo": ["<user_id>", …]}
```

- Salen las personas del equipo, activas en OikSys, a las que la resolución de `oiksys.permisos.v1` da esa
  acción sobre al menos un cliente. `clientes` es su alcance efectivo, después de las excepciones. Los invitados no
  salen nunca, ni en `sin_correo`. En el código: cada fila de `identities` que no es invitada, resuelta con la misma
  función que `GET /internal/permisos/v1/personas/<id>` (`PermisosStore.person`) y en la misma foto de la base; una
  persona dada de baja en `oiksys_users` no sale. `personas` y `sin_correo` van ordenadas por `user_id`.
- **`clientes` lleva el mismo ID de cliente que `oiksys.permisos.v1`**, sin traducir:
  - hoy, el UUID del proyecto de Plane, que en Anuncios es `clients.id`;
  - cuando entre el ID propio de OikSys (`cl_…`, de #272, con la regla que fije #297), ese ID, que en Anuncios es
    `clients.oiksys_client_id`.

  Anuncios cruza con la columna que corresponda al formato del ID. Si un ID no casa con ningún cliente `ads`,
  **no se envía a ciegas**: la franja lo cuenta como `cliente_desconocido` en su registro. Así el día del cambio de
  ID el cruce no falla en silencio. El cambio de formato es un cambio de `permisos.v1`, y este contrato lo sigue.
- `email` es el claim `email` **verificado** del OIDC, en minúsculas, con el ciclo de vida de abajo. El correo no
  identifica a nadie: solo es la dirección de envío. Quien no lo tiene va a `sin_correo`, y no se descarta en
  silencio: Anuncios lo cuenta en el registro de la franja. Se busca por el ID de OikSys (`oiksys_users.id`, el
  `user_id` de la lista) en el vínculo de ese emisor. Sin login propio configurado en el BFF, todas las personas van
  a `sin_correo`.
- El correo no es único: dos personas pueden compartir dirección. Anuncios deduplica por dirección en cada envío, y
  cada dirección recibe un solo resumen por cliente y franja.
- Hay una sola lectura para todos los clientes, no una por cliente. El cruce con los clientes `ads` lo hace Anuncios.
  Sustituye a `/clients/{id}/members`, que `oiksys.identity.v1` dejaba previsto para A5.
- `ETag` y caché de 15 s como mucho, igual que en `permisos`: `Cache-Control: private, no-cache` y un `ETag` fuerte
  sobre el cuerpo; con `If-None-Match` igual, 304 sin cuerpo. El BFF no guarda la lista: la calcula en cada petición.
  Si no puede resolverla entera (la base, una persona), 503 `unavailable`, nunca una lista parcial. Si el BFF no
  responde, **no se envía** esa franja: nunca se manda con una lista vieja ni a todos.
- Errores, con `{"error": {"code": …}}` y `Cache-Control: private, no-store`: 404 fuera del peer `proxy` o sin
  credenciales configuradas, 405 si no es `GET`, 401 `invalid_service`, 403 `scope_forbidden` sin `directorio:read`,
  400 `invalid_request` si sobran o faltan parámetros, se repiten, la acción no existe o `app` no es por cliente,
  403 `app_forbidden` si la app no es del servicio y 503 `unavailable`. Ningún error lleva direcciones ni el mensaje
  de la base.
- Los nombres con `@` salen `null`, como en `nexo-people.v1`. El correo solo sale aquí, por el listener interno y
  hacia un servicio con credencial. Nunca va al navegador ni al registro.
- **Anuncios no guarda los correos:** ni en `digest_runs`, ni en sus logs, ni en su base. Los usa solo al enviar, con
  la caché de 15 s. El registro de la franja lleva IDs de OikSys (`sin_correo`, enviados, rechazados), nunca
  direcciones.

El cliente de Anuncios (`anuncios.directorio_correo`) valida la respuesta entera y cruza los IDs con un catálogo
explícito de clientes. A valid `cl_` absent from Anuncios is ignored and counted in aggregate; a person with no local
clients is omitted. A malformed ID, an unknown Plane UUID, another invalid field, a failed or oversized response
invalidates the whole list; there is no stale fallback. This changes the consumer's local filtering, not the directory
API or its schema. Conserva las direcciones solo en memoria y sus errores no las
incluyen. Por sí solo no consulta al BFF ni envía correo: lo llama el emisor (`anuncios.emisor_correo`) una vez en
cada franja, y si falla no envía nada. Lo lee en `ANUNCIOS_DIRECTORIO_URL`, vacía hasta que el BFF sirva esta ruta,
con la credencial de `ANUNCIOS_REGISTRO_CREDENCIAL`. Solo manda esa credencial a
`http://proxy:8081/internal/directorio/v1/destinatarios`: con otra URL no lee (`directorio_no_valido`), y nunca a
través de un proxy del entorno. Cruza los IDs con todos los clientes de Anuncios, no solo los
`ads`: un cliente `shadow` con permiso no es un cliente desconocido, pero nunca se envía. Sin nadie con correo
verificado (con el login propio cerrado, todos en `sin_correo`) el emisor no envía y `correo emisor` no da `listo`
(`destinatarios=sin_destinatarios`). Los cuerpos que sirve el BFF para eso están en
`modulos/anuncios/fixtures/directorio-v1/`, y los comprueban los dos lados (`tests/directorio-anuncios.test.mjs` y
`modulos/anuncios/tests/test_directorio_bff.py`).

## Nombres para servicios (#466)

`GET /internal/directorio/v1/nombres?app=anuncios`

```json
{"schema_version": "oiksys.directorio.v1", "app": "anuncios",
 "personas": [{"user_id": "<sub de identity.v1>", "display_name": "…"}]}
```

Sirve para que un módulo diga **quién escribió algo** que guarda solo con el ID de OikSys: los comentarios de
Anuncios (A8) guardan el autor como `{source: "oiksys", id}`, y el navegador no puede leer este directorio.

- El mismo transporte, la misma credencial y el mismo alcance `directorio:read` que `destinatarios`, con los mismos
  errores. Solo admite `app`, que tiene que ser una app por cliente del servicio.
- Salen las personas del equipo, activas en OikSys, a las que `oiksys.permisos.v1` da **alguna** acción de esa app
  sobre al menos un cliente: las mismas que saldrían en `destinatarios` con alguna acción. Van ordenadas por
  `user_id`. Los invitados y las bajas no salen nunca.
- Solo el ID y el nombre visible, recortado. Quien no tiene un nombre que mostrar (vacío, solo espacios o con `@`) **no
  sale**: `display_name` es siempre un texto con algo. **Nunca el correo ni el alcance de clientes.** No depende del
  login propio: sin él, los nombres salen igual.
- `ETag`, 304 y como mucho 15 s de caché, como `destinatarios`. Quien ya no tiene ninguna acción de la app deja de
  salir, y su nombre con él: Anuncios pone entonces `name: null`, igual que para quien no tiene nombre.
- Anuncios lo pide en el mismo BFF que `permisos` (la ruta de `ANUNCIOS_PERMISOS_URL` cambiada por esta), con
  `ANUNCIOS_REGISTRO_CREDENCIAL`, solo cuando un hilo tiene comentarios de OikSys. Si no responde, la ruta no existe
  (un BFF anterior) o el documento no tiene esta forma, los comentarios se leen sin nombre: el nombre no decide nada.
  Una entrada inválida (ID que no es un UUID canónico, nombre vacío o repetido) se ignora y las demás valen: una persona
  no deja sin nombre a las otras (NO APTO de #509 a `e530372`).
  La muestra que comprueban los dos lados es `modulos/anuncios/fixtures/directorio-v1/nombres.json`.

## El correo: dónde se guarda y cuándo se borra

El correo va **atado al vínculo nativo `(iss, sub)` del login propio**, no a la persona: es una columna de
`oiksys_identities` (`email`, con su `email_verified_at`), no de `oiksys_users`. Así una dirección vieja no sigue
recibiendo resúmenes de clientes, por ejemplo la de un buzón que ya es de otra persona o la que el IdP dejó de
verificar. Las reglas:

1. **Solo lo escribe un login del emisor del login propio**, el `issuer` configurado en el cliente OIDC del BFF.
   Ningún otro vínculo de la persona lo toca, ni lo lee el directorio.
2. **Un login con el claim `email` ausente, o con `email_verified` distinto de `true`, lo borra** (`NULL`). No conserva
   el anterior.
3. **Si el vínculo se quita o se recrea** (cambia la `generation` de la migración 6), el correo se borra con él. El
   vínculo nuevo no lo tiene hasta su siguiente login verificado.
4. **Una persona dada de baja no sale** (`oiksys_users.status = 'disabled'`), aunque su vínculo conserve el correo.

Cada escritura o borrado del correo va a `oiksys_identity_audit`, sin la dirección: solo «correo puesto» o
«correo borrado» y el motivo. El actor es la propia persona.

En el código (`IdentityMap.recordEmail`, migración 12): en cada login propio con vínculo, antes de crear la sesión,
el BFF guarda `email` y `email_verified_at` si el claim llega con `email_verified: true` y forma de dirección, o los
pone a `NULL`. La escritura va atada a lo que resolvió ese login: la persona y la `generation` del vínculo. Si entre
la resolución y el guardado el vínculo se retiró, se recreó (para otra persona o para la misma) o la persona se dio
de baja, no se escribe nada, el login falla con 401 `identity_changed` y no hay sesión. La forma es la que acepta `anuncios.directorio_correo` (ASCII imprimible, 254 caracteres como mucho,
una sola `@`, punto en el dominio y nada de `<>(),;:"\[]`): ese cliente invalida la lista entera si una dirección no
la cumple, así que el BFF no la guarda y la persona sale en `sin_correo`. Si no puede guardarlo, el login falla (503) y no hay sesión. Solo se audita un cambio, con las
acciones `email_set`, `email_cleared_missing`, `email_cleared_unverified` y `email_cleared_invalid`. Retirar el
vínculo borra la fila y el correo con ella. La migración añade las dos columnas al final, con `NULL`: un BFF
anterior sigue insertando vínculos como siempre.

## Preferencias: son de Anuncios

La baja y el «solo el de la mañana» son lógica de Anuncios. Se guardan en la base `anuncios`, con el **ID de OikSys**
de la persona como clave (`correo_preferencias(user_id, activo, solo_manana)`). El BFF solo da el directorio:
quién es, su ID y su correo verificado. La regla es la de Analysis: sin fila, se reciben los dos correos.

- La persona las cambia en `GET`/`PUT /api/anuncios/v1/correo/preferencias`, con su aserción de identidad. El perfil
  del shell solo lleva un enlace a esa pantalla.
- El API de Anuncios responde `{ "activo": true, "solo_manana": false }` por defecto si no hay fila. `PUT`
  exige exactamente esos dos booleanos y el origen de la aplicación; solo cambia la fila de la persona autenticada.
  Sin identidad o sin base falla cerrado. La pantalla y el enlace desde el perfil son cortes posteriores.
- **La baja con un clic** (`List-Unsubscribe-Post`, RFC 8058) llega sin sesión: es un `POST` del gestor de correo.
  Necesita una ruta pública exenta de `forward_auth`, como `/api/anuncios/salud`:
  `POST /api/anuncios/correo/baja/<token>`, con un token firmado por Anuncios que solo puede dar de baja a las
  personas incluidas en ese envío. **Es un cambio del proxy**, y es de Plataforma.
- El POST acepta `application/x-www-form-urlencoded` con `List-Unsubscribe=One-Click`; un token válido pone
  `activo=false` a las personas incluidas en el envío, sin modificar `solo_manana`. Cada cambio efectivo se audita
  por persona y envío; repetirlo sin reactivación no crea eventos nuevos. Sin clave o base responde 503; un token
  inválido no modifica preferencias. El archivo `ANUNCIOS_CORREO_BAJA_KEY_FILE` contiene JSON con `actual` y
  `anteriores` (lista), cada clave en base64 de al menos 32 bytes. La actual firma; todas verifican, para que una
  rotación conserve los enlaces ya enviados. Quien opera la instalación pone ese fichero; la configuración de la ranura lo monta
  desde `ANUNCIOS_CORREO_BAJA_KEY`. El token caduca a los 90 días del envío; entonces la ruta lleva a las
  preferencias con login. La página de confirmación avisa si el buzón es compartido, sin mostrar direcciones.
  Los registros de acceso de Anuncios no incluyen la URL con el token.

El transporte SMTP preparado en `anuncios.smtp_correo` llega apagado: con flag `0` no lee ficheros ni abre red;
solo acepta `1` explícito. `ANUNCIOS_SMTP_FILE` apunta a un JSON con `host`, `port`, `usuario`, `contrasena`,
`remitente` y `seguridad` (`ssl` o `starttls`); quien opera la instalación pone el fichero mediante `ANUNCIOS_SMTP_CONFIG`. Requiere
TLS y firma de baja, y los errores no incluyen direcciones ni credenciales. **El emisor** (`python -m anuncios.correo
enviar`, A5c-E1) resuelve destinatarios con este directorio, aplica las preferencias, deduplica por buzón y reserva
(persona, franja) en `correo_envios` antes de abrir SMTP. Un error de transporte puede llegar después de que el
servidor aceptase el mensaje: el transporte lo distingue (`smtp_incierto`) y el emisor no lo reintenta nunca; solo
repite lo que no llegó al servidor (`smtp_no_disponible`).
- Traer las bajas y los «solo mañana» que ya hay en Analysis (`analysis_digest_preferences`, por
  `oiksys_users.plane_user_id`) es una importación única de datos vivos: la hace quien opera la instalación, antes de A5c.
  La orden es `python -m anuncios.correo preferencias importar` (ensayo, recibo, comparación y vuelta en el README de
  Anuncios). Lee el export v1 de Plane o la v2 (`oiksys-ads-preferencias-analysis-v2.md`),
  que añade el rol 10 de la decisión 3.

## Antes del cambio de emisor (A5c)

Como en A5a, se compara antes de enviar. En cada franja, la lista de destinatarios de Anuncios, cliente a cliente,
frente a la de `recipients(slot=…)` de Analysis (un export de solo lectura, como `export_analysis_digest`). Cada
diferencia se corrige **en el panel**, no en el código, hasta que no quede ninguna.

`anuncios.comparar_destinatarios` compara los pares `(persona, cliente)` después de aplicar las preferencias de la
franja. Devuelve solo recuentos y estado; no incluye direcciones, nombres ni IDs. No acredita una lista vacía ni
un vínculo o cliente que no puede resolver. Si dos proyectos distintos de Analysis se asignan al mismo cliente,
sale `proyectos_ambiguos`, nunca un cero; sí se permiten los alias UUID y `cl_` del mismo cliente en el catálogo.
El llamador debe obtener cada vínculo Plane→OikSys del BFF con su
`generation` vigente (`GET /internal/identity/v1/plane/<uuid>`, alcance `identidad:resolve`). Desde #446 el proxy
lo admite también desde `OIKSYS_IDENTITY_PLANE_PEERS`, donde el kit del proxy pone las IP fijas de las ranuras de
Anuncios; hasta que lo fije, solo desde el MCP. Esta función aún no consulta al BFF ni
guarda el resultado, y no sustituye la comparación acreditada que exige el kit.

## Decisiones

1. **De dónde sale el correo: decidido, opción (a)** (sub de Módulos y Plataforma, 31-10). La única fuente es el
   claim `email` del OIDC, y solo si `email_verified` es `true`. El BFF lo guarda en minúsculas en cada login propio
   (en el vínculo nativo, ver arriba). Ni Plane ni el BFF lo tienen hoy: `nexo-people.v1` no lleva correo, por la decisión
   del 30-10 de datos mínimos. Por eso **A5c espera a que se abra el login propio al equipo**. Hasta entonces, quien
   no tenga correo sale en `sin_correo`.
2. **La plantilla de `anuncios · leer` empieza vacía.** Hasta que el panel la rellene, no hay destinatarios. Es lo
   correcto, porque deniega por defecto, pero la comparación de arriba lo marcará todo como diferencia hasta entonces.
3. **El rol 10 de Plane (lector): preferencia, no acción.** Analysis no le manda el correo, aunque vea el muro. En
   OikSys, eso es «tiene `anuncios · leer` pero no recibe el correo». Una acción aparte (`anuncios · correo`) **no
   sería aditiva**: las acciones están fijas en `src/permisos.mjs` (`ACTIONS = ["leer", "editar", "borrar"]`), en el
   `CHECK (action IN (...))` de la migración 8 y en la enumeración de `permisos.v1`. Exigiría una migración y cambiar
   ese contrato. Por eso se queda como **preferencia de la persona** en Anuncios.

   Consecuencia para la importación de las preferencias (antes de A5c): además de traer las bajas y los
   «solo mañana» de `analysis_digest_preferences`, **siembra `activo = false`** para quien hoy queda fuera del correo
   por ser rol 10 en todos sus proyectos `ads`. Si no, al darle `anuncios · leer` empezaría a recibirlo, y la
   comparación de A5c lo marcaría como diferencia. Si alguien es rol 10 en unos clientes y 15 o 20 en otros, la
   preferencia por persona no basta: se cuenta y se lleva a la comparación, y no se decide en la importación.
