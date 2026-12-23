# La lectura de Jev del productor del host: `oiksys.jev-lectura.v1`

#634. Ficha: oiksys `apps/portal.md`
y `apps/equipo.md`.

El productor de lecturas del host (timers `analysis-ai-reading` y `analysis-jev-reading`, código en
`Plane-v2/plane/deploy/analysis-ai-reading/`) **lee** del BFF los interruptores de la lectura de Jev al empezar cada
pasada y, al acabar, **deja** su estado de gasto. Quien administra los ve y los cambia en Administración → «Lectura
de Jev».

**Una sola fuente por dato:**

| Dato | Fuente |
|---|---|
| Imágenes y fotogramas, sí o no | El BFF (`oiksys.config.v1`, grupo `jev`), con auditoría |
| Presupuestos, techos de código y lo gastado | El productor, que los publica en su estado |

Nadie sincroniza un dato con otro.

## Los ajustes, en `oiksys.config.v1`

| Clave | De fábrica | Qué hace |
|---|---|---|
| `jev.imagenes` | `true` | Jev ve la imagen de cada anuncio (`images_enabled` del productor) |
| `jev.fotogramas` | `false` | Jev ve fotogramas de cada vídeo (`video_frames_enabled`). Necesita `jev.imagenes`: un `PUT` que deje los fotogramas sin las imágenes da `400 invalid_settings` con `key: "jev.fotogramas"` |

- **De fábrica:** son los valores que tenía el `config.json` del host el 05-11. Un BFF recién desplegado no cambia lo
  que hace el productor.
- **Cuándo valen:** cada cambio se audita en `settings_audit` y sale en el Registro como cualquier ajuste. Vale desde
  la **pasada siguiente**; la que está en curso no cambia.

## Servicio: `/internal/jev/v1/*`

- **Por dónde:** solo por el listener interno del proxy (`:8081`), desde la IP del host (`OIKSYS_JEV_PRODUCTOR_IP`;
  por defecto `0.0.0.0`, es decir, nadie). El proxy deja pasar solo los dos verbos de abajo, quita `Cookie` y
  limita el cuerpo a 4 KiB.
- **Credencial:** en el BFF, una entrada propia en el fichero de servicios (`OIKSYS_PERMISOS_SERVICES_FILE`):
  `{"jev-productor": {"token_sha256": "…", "apps": [], "jev": "productor"}}`.
  - Con `jev: "productor"`, `apps` puede ir vacío.
  - Ese alcance no da permisos, directorio, registro de clientes ni el resolutor de Plane, y ningún otro alcance
    da este.

| Ruta | Respuesta |
|---|---|
| `GET /internal/jev/v1/ajustes` | `200 {"schema_version": "oiksys.jev-lectura.v1", "version": 7, "ajustes": {"imagenes": true, "fotogramas": false}}`. `version` es la de `oiksys.config.v1` |
| `PUT /internal/jev/v1/estado` | `200 {"schema_version": "oiksys.jev-recibo.v1", "recibido_en": <ms>}`. Sustituye el estado anterior entero (idempotente). **No se audita** y no cambia ningún ajuste |

Errores, con cuerpo `{"error": {"code": "…"}}`:

| Código | Cuándo |
|---|---|
| **404** | Fuera del listener interno, o sin fichero de servicios |
| **405** | Otro verbo |
| **401** | Sin Bearer válido |
| **403** | `scope_forbidden`: la credencial no tiene `jev: "productor"` |
| **400** | `invalid_request` (con query) o `invalid_estado`: el documento no cumple, pasa de 4 KiB o no es `application/json`. No se guarda nada |
| **503** | La base no responde. El productor cae a lo último bueno |

### El documento de estado (`oiksys.jev-estado.v1`)

Solo agregados: nada personal, ningún nombre de cliente ni de anuncio y ningún secreto. Las claves son exactas: una
clave de más es 400.

```json
{
  "schema_version": "oiksys.jev-estado.v1",
  "generado_en": "2026-11-05T14:35:10+01:00",
  "pasada": { "id": "2026-11-05T14:30:00+01:00", "perfil": "analysis-jev.v2-images.v1" },
  "ajustes": { "origen": "bff", "imagenes": true, "fotogramas": false },
  "presupuestos": [
    { "id": "mensual", "gastado_nano": 1234000000, "limite_nano": 38000000000, "techo_nano": null },
    { "id": "visual_mensual", "gastado_nano": 400000000, "limite_nano": 15000000000, "techo_nano": 15000000000 },
    { "id": "visual_diario", "gastado_nano": 20000000, "limite_nano": 500000000, "techo_nano": 500000000 }
  ],
  "experimentos": [
    { "id": "fotogramas", "gastado_nano": 1000000000, "techo_nano": 1000000000 }
  ],
  "resultado": { "estado": "budget_exhausted", "clientes": 8, "agotadas": 2, "fallidas": 0 }
}
```

- **`generado_en`:** ISO con zona. No puede ir más de 5 minutos por delante del BFF ni ser más viejo que la
  frescura (26 h).
- **`pasada`:**
  - `id`: la franja, con `[A-Za-z0-9:._+-]`, 64 como mucho;
  - `perfil`: el contrato de Jev que usó (`[a-z0-9._-]`).
- **`ajustes.origen`:** de dónde sacó los interruptores esa pasada:
  - `bff`;
  - `ultimo_bueno`: la última respuesta del BFF, guardada por el productor;
  - `config_json`: el fichero del host, si nunca hubo respuesta.
- **Importes:** en nano-USD enteros (10⁻⁹ USD), de 0 a 10¹². Es la unidad del ledger del productor.
  - `limite_nano`: el presupuesto efectivo, el menor entre el configurado y el techo;
  - `techo_nano`: el techo del código, o `null` si no lo hay.
- **Presupuestos, lista cerrada:**
  - `mensual`: el general de Jev;
  - `visual_mensual` y `visual_diario`: la lectura visual.
- **Experimentos, lista cerrada:** `fotogramas` (su techo es en total, no mensual).
- Un presupuesto o un experimento nuevo **se añade aquí y en `src/jev.mjs` antes** de que el productor lo mande.
- **`resultado.estado`:**
  - `ok`;
  - `aviso`: alguna lectura falló;
  - `budget_exhausted`: alguna lectura de Jev salió sin presupuesto. Lo dice `agotadas`.

  `agotadas` y `fallidas` no pueden pasar de `clientes`.

## Panel: `GET /api/admin/jev`

Con la sesión de quien administra; al resto, 403.

```json
{ "schema_version": "oiksys.jev-lectura.v1", "frescura_horas": 26, "reciente": true,
  "generado_en": "2026-11-05T14:35:10+01:00", "estado": { "…": "el documento de arriba" } }
```

Con más de 26 h desde `generado_en`, o sin estado, `reciente` es `false` y `estado` es `null`: el panel dice «sin
datos recientes del productor» y la hora del último, nunca cifras viejas.

## Si el BFF no responde

El productor guarda cada respuesta buena de `GET /ajustes` en `~/.local/state/analysis-jev/ajustes-bff.json`.

- **Si el BFF no responde,** usa ese fichero. Si tampoco existe, usa los interruptores del `config.json` del host.
- **Cómo se sabe:** lo dice en `OIKSYS-RESULTADO` y en `ajustes.origen` del estado siguiente.
- **Por qué hay fichero:** si el último bueno fuera siempre el `config.json`, un apagado hecho en el panel se
  desharía con una caída del BFF.
- **No es una segunda fuente:** es la última respuesta de la única.

## Vuelta atrás

- **El productor:** se vuelve al de antes, que lee solo el `config.json`, con el kit del host. Antes de volver se
  copian al `config.json` los valores vigentes del panel, para que la lectura del día siguiente siga igual.
- **El BFF:** la migración 14 solo añade `jev_estado`. El binario anterior (esquema mínimo 13) acepta la base e ignora
  los dos ajustes y el estado.
