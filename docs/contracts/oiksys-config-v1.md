# Ajustes para el panel de administración: `oiksys.config.v1`

Corte C1a de #205. Ficha y relación con Plane:
oiksys `apps/equipo.md`.

El panel de administración configura toda la app y sus usuarios (decisión del 30-10), pero **no guarda la
configuración de nadie**. Cada dueño (el BFF, el MCP, cada módulo) conserva sus ajustes y los sirve con este
contrato. El panel los pide desde el navegador, con la sesión de quien administra, y si un dueño no responde
solo su bloque dice «no disponible».

**Nunca** pasan por aquí los secretos, los despliegues, el edge ni el host. Los propietarios fijos tampoco:
siguen en su fichero, para que una mala configuración nunca deje la app sin nadie que la administre.

## Dónde se sirve

| Dueño | Ruta | Estado |
|---|---|---|
| BFF | `GET` y `PUT /api/admin/config` | Hecho (C1a) |
| Cada módulo | `GET` y `PUT /api/<módulo>/v1/config`, tras el proxy con `forward_auth` | Cuando lo implemente (C3) |

## `GET`

Responde 403 si quien pide no administra. Si administra, responde 200 con:

```json
{
  "schema_version": "oiksys.config.v1",
  "owner": "bff",
  "version": 3,
  "can_edit": true,
  "settings": [
    { "key": "administran.roles", "type": "roles", "label": "Quién administra", "help": "…",
      "options": [{ "value": "admin", "label": "Administrador" }], "default": ["admin", "management", "administration"],
      "value": ["admin", "management", "administration"] },
    { "key": "personas.incluir_clientes", "type": "boolean", "label": "Clientes en el directorio", "help": "…",
      "default": false, "value": false }
  ]
}
```

- **Tipos:**
  - `boolean`;
  - `roles`: una lista sin repetidos de valores de `options`.

  Un tipo nuevo se añade aquí antes de usarlo, para que el panel sepa dibujarlo.
- **`value`:** el valor vigente. Sin fila guardada, o si la guardada ya no es válida (por ejemplo, un rol que
  salió de la matriz), vale `default`.
- **`version`:** cuenta los cambios auditados del dueño.
- **`group`** (opcional, aditivo): la pestaña del panel donde va el ajuste. Hoy `clientes` (pestaña Clientes) y
  `jev` (pestaña Lectura de Jev, #634); sin `group`, va en Ajustes. Un panel que no lo conoce los pinta todos juntos, como antes.

## `PUT`

Cuerpo: `{ "version": 3, "values": { "personas.incluir_clientes": true } }`. Va con `Origin` y `X-CSRF-Token`,
como el resto de escrituras del BFF.

| Respuesta | Cuándo |
|---|---|
| **200** `{ "version": 4 }` | Se guardó todo, en una transacción |
| **400** `{ "error": "invalid_settings", "key"? }` | Clave desconocida, valor del tipo equivocado o `values` vacío |
| **403** | Quien pide no administra, o falta el CSRF |
| **409** `{ "error": "version_conflict", "version": 4 }` | Alguien cambió algo después de la lectura: se relee y se vuelve a intentar. Nunca se pisa |
| **503** `{ "error": "iam_unavailable" }` | No se pudo retirar la excepción de MFA para una persona que pasaría a necesitarlo; no se guarda el cambio |

Cada clave cambiada deja una fila de auditoría con quién, la clave, el valor anterior, el nuevo y cuándo (en
el BFF, `settings_audit`).

## Ajustes del BFF

| Clave | De fábrica | Qué hace |
|---|---|---|
| `administran.roles` | `admin`, `management`, `administration` | Los roles que confirman roles, dan altas y bajas y cambian ajustes (`can_manage_roles` en `/auth/session`). Los propietarios administran siempre. Un cliente nunca. Vale desde la petición siguiente, sin cerrar sesiones |
| `mfa.roles` | `[]` | Roles para los que se exige segundo factor además de quienes administran. Si IAM no puede quitar la excepción del grupo, no se guarda una nueva obligación. Al quitarla, la excepción se sincroniza después y se reintenta |
| `personas.incluir_clientes` | `false` | Si los clientes invitados de Plane salen en la lista de personas (`/api/admin/roles`). Grupo `clientes` |
| `clientes.pueden_entrar` | `true` | Si los clientes invitados ven sus datos en OikSys. Con `false`, `/auth/session` de un invitado da `client_access: false` y `projects: []` (para el aviso y la salida) y el resto de `/api/` le da 403; vale desde su petición siguiente. El equipo no nota nada y la cuenta de Plane del cliente no cambia. Quién es invitado lo dice Plane: si Plane no responde, vale su última clasificación (#226) hasta la primera petición con Plane de vuelta; «Dar de baja» (`/api/admin/identities`, `desactivar`) cierra al momento las sesiones del login propio, solo donde se ofrece (equipo con vínculo, ni uno mismo ni propietarios); no cierra sesiones solo de Plane, y a un cliente con login propio el panel no le ofrece baja individual ni le revoca la sesión. Ver `docs/runbooks/clientes-acceso.md`. Grupo `clientes` (oiksys#133) |
| `jev.imagenes` | `true` | Si Jev ve la imagen de cada anuncio en la lectura del productor del host. Grupo `jev` (Administración → «Lectura de Jev»). Vale desde la pasada siguiente: el productor lo lee al empezar ([`oiksys.jev-lectura.v1`](oiksys-jev-lectura-v1.md), #634) |
| `jev.fotogramas` | `false` | Si Jev ve fotogramas de cada vídeo. Necesita `jev.imagenes`: un `PUT` que los deje sin imágenes da 400 con `key: "jev.fotogramas"`. Grupo `jev` |

## Cambio de ranura y vuelta atrás

La migración 4 solo añade `settings` y `settings_audit`: el binario anterior (esquema mínimo 3) sigue
aceptando la base, y el nuevo exige al menos 4. Antes de cambiar quién administra, debe haber terminado
el cambio de tráfico y la parada de la ranura vieja, incluidas sus peticiones en curso.

Volver a un binario anterior a #207 conserva los datos, pero **ignora los ajustes**: vuelve a conceder
administración a `admin` y `management`, y deja de concederla a `administration`. Si ya se cambió la
política, esa vuelta atrás no preserva los permisos; debe evaluarse antes de ejecutarla.

The BFF accepts `OIKSYS_BFF_PERSON_CACHE_TTL_MS`, either a non-negative integer in milliseconds for all four routes (default `0`, disabled), or four comma-separated non-negative integers for notices, notifications, inbox and plan, in that order (for example `0,1000,0,0` caches only notifications). The per-process cache applies only to Inicio's notices, notifications, inbox and plan reads; browser responses remain private and no-store. Writes handled by the process clear its entries. Permission changes made outside that process are reflected by the existing permissions, registry and settings revisions where available; remaining changes are bounded by the TTL. `deploy/bff/compose.yaml` passes it to each slot (`0` when the line is absent); in production it is changed with the frame kit, `kit-frame.toml` with `STEP=person-cache` and `VALUE`, which validates the value with this same rule and rolls back to the exact previous `config.env` (`deploy/bff/README.md`, «Frame kit steps»).
