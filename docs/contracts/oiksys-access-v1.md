# `oiksys.access.v1`: acceso de cada rol a cada sección

Del BFF, para el panel de Administración (oiksys#140). Las **secciones** siguen en el build
(`content/roles.json`: raíl, shell y `nav.json`). Aquí solo cambia el **nivel** de cada rol en las secciones que
el propio BFF sirve y comprueba con `canSee` (`/api/sections/*`): `home`, `plan`, `results`, `studio` y
`paid`. Ese nivel se guarda en la base `bff` (`role_access`) sobre la semilla.

**Lo que no gobierna** (alcance acordado con cc1): los módulos (Anuncios, Tableros, Equipo, Administración,
Webs…) quedan fijos. Su entrada la decide `identity.v1` en el proxy, y la de Administración, `can_manage_roles`
(Ajustes → «Quién administra»). El panel los muestra en solo lectura. Llevar la matriz a los módulos sería otro
corte, con cambio de contrato de `identity.v1`.

## Lectura y escritura

`GET /api/admin/access`, solo con `can_manage_roles` (si no, 403; con parámetros, 400):

```json
{"schema_version": "oiksys.access.v1", "version": 3,
 "sections": [{"id": "home", "label": "Inicio", "editable": true}, {"id": "ads", "label": "Anuncios", "editable": false}, …], "roles": [{"id": "admin", "label": "Administrador"}, …],
 "access": {"admin": {"home": "full", …}, …}, "seed": {"admin": {"home": "full", …}, …}}
```

Los niveles son `full`, `partial` y `none`, y `full` y `partial` dejan entrar. El rol `client` no sale ni se
edita aquí: los invitados se gobiernan con «Los clientes pueden entrar».

`PUT /api/admin/access` con CSRF: `{"version": 3, "changes": [{"role", "section", "level"}]}` (entre 1 y 200
cambios, sin repetir rol y sección). Respuestas:

| Respuesta | Cuándo |
|---|---|
| 200 `{"version"}` | Guardado. Vale desde la petición siguiente de cada persona |
| 400 `invalid_access` | Rol o nivel desconocidos, una sección que no es del BFF, lista vacía o repetida |
| 403 `forbidden` | Quien escribe ya no vale: dentro de la transacción se comprueban otra vez su rol, que su sesión sigue y su ancla OIDC (como `/api/admin/identities`). Salir, darse de baja o perder el vínculo con el cuerpo a medias no deja escribir |
| 403 `own_role` | Un rol que no es `admin` intenta cambiar su propio acceso (un propietario sí puede) |
| 409 `version_conflict` | Otro cambio entró antes; trae la `version` actual |

Todo va en una transacción bajo el bloqueo `bff.ajustes`, el mismo de los ajustes y los roles. Cada cambio
efectivo deja una fila en `role_access_audit`, que no se puede modificar ni borrar. Esas filas salen en el
registro (`oiksys.audit.v1`, `kind: "acceso"`, con `role`, `section`, `before` y `after`). La `version` cuenta
esas filas.

## Sin base

Si el BFF no puede leer `role_access`, `canSee` usa la semilla de `content/roles.json`. La semilla nunca abre
más de lo que ya abría. Una fila con un rol o un nivel que ya no existen, o con una sección que no es del BFF, no
cuenta. Ninguna fila puede cambiar el acceso a un módulo ni a Administración.

## Migración y vuelta atrás

La migración 7 solo añade `role_access` y `role_access_audit`. El binario nuevo exige el esquema 7; el anterior
(mínimo 6) sigue aceptando la base. Volver a un binario anterior conserva los datos, pero **ignora** lo editado:
todos los roles vuelven a la semilla. Si se cerró una sección desde el panel, esa vuelta atrás la reabre según
la semilla, y hay que evaluarlo antes de hacerla.
