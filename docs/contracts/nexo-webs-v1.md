# Webs API v1

Base: `/api/webs`, JSON privado sin caché. Sesión NEXO verificada en cada petición;
escrituras con `Origin: https://oiksys.example`, `X-CSRF-Token` y JSON.
Errores `{error:{code}}` (400/401/403/404/405/409/413/415/503).

Permisos persistidos en la base del BFF (Postgres desde #164), configurables solo por owner UUID del BFF. El owner
conserva todas las capacidades. Invitados no acceden. Defaults: internos leen;
`workspace_admin` (workspace.role=20 nativo de Plane) puede crear/publicar/decidir.
Roles BFF confirmados y UUID explícitos se pueden añadir/quitar desde administración;
propuestas de perfil nunca cuentan. Cada acción tiene regla independiente.
Lectura exige permiso `read` y pertenencia al project_id si la web tiene cliente;
owner ve todas. Para gestionar una web por sesión también debe poder leerse.
Los estáticos de Vista son públicos: asociar cliente limita catálogo/auditoría,
no vuelve privado el contenido publicado.

`Capabilities`: `{can_read,can_add,can_publish,can_decide,can_admin,can_upload}` (booleanos).
`can_upload` es alias de `can_publish`. `can_admin` solo owner.

- `GET /api/webs/admin` → `{revision,permissions,storage_warning_bytes,storage:Storage,audit:[AdminEvent]}`, solo owner.
- `PUT /api/webs/admin` → mismo resultado. Cuerpo
  `{expected_revision:number,permissions:{read:Rule,create:Rule,publish:Rule,decide:Rule},storage_warning_bytes:number,comment:string}`.
  Reemplazo completo; comentario obligatorio 1–1000 caracteres; carrera 409.
  `Rule`: `{all_internal:boolean,roles:string[],user_ids:UUID[]}`.
  Roles aceptados: `workspace_admin` y roles BFF `admin`, `management`, `studio`, `paid`,
  `accounts`, `agile`, `administration`, `client` (invitados siguen excluidos).
  Umbral entero positivo en bytes, inicial **5000000000** (5 GB decimales).
  `Storage`: `{used_bytes,warning_bytes,warning:boolean,retention:"keep_all"}`; suma
  tamaños lógicos de versiones registradas; warning cuando used_bytes > warning_bytes.
  Se conservan todas; no se borran versiones automáticamente.
  Cada cambio audita actor/fecha/antes/después/comentario de forma append-only.
  Cambiar regla `publish` revoca todos los tokens existentes; regenerar después.
  `AdminEvent`: `{id,actor_id,created_at,action,web_id:null|string,before_value,after_value,comment}`.
  Incluye altas y generación/revocación de tokens, jamás tokens ni hashes.

- `GET /api/webs` → `{webs:[Web],capabilities:Capabilities}`.
- `POST /api/webs` → 201 `{web:Web,publish_token:string}`. Cuerpo exacto:
  `{slug,name,project_id?:UUID|null,source:{type:"github"|"upload",repository?:"https://github.com/owner/repo"}}`.
  Slug minúsculo `[a-z0-9][a-z0-9-]{0,62}`, excluidos api/auth/shell/aplicaciones/healthz/admin.
  Nombre 1–120 caracteres. Token opcional: solo se emite si el creador tiene permiso publish; se muestra una sola vez, solo hash en la base.
- `GET /api/webs/<slug>` → `{web:Web,versions:[Version],capabilities:Capabilities}`.
- `GET /api/webs/<slug>/versions` → `{versions:[Version],capabilities:Capabilities}`.
- `GET /api/webs/<slug>/versions/<label>` → `{web:Web,version:Version,decisions:[Decision],capabilities:Capabilities}`.
- `POST /api/webs/<slug>/versions/<label>/decisions` → `{version:Version,decision:Decision}`.
  Cuerpo exacto `{state:"aprobada"|"descartada",comment:string,expected_state:"propuesta"|"aprobada"|"descartada"}`.
  Comentario obligatorio 1–1000 caracteres. Estado esperado evita carreras; conflicto 409.
  Cambio de estado auditado; ninguna aprobación publica ni notifica.
- `POST /api/webs/<slug>/publish-token` → `{publish_token:string}`. Permiso publish,
  cuerpo `{}`; rota e invalida el token previo.
- `DELETE /api/webs/<slug>/publish-token` → `{revoked:true}`, permiso publish, sin cuerpo.
- `POST /api/webs/<slug>/ingest?label=<label>&source_type=commit|branch|upload&source_ref=<ref>`
  → 201 `{version:Version}`. Cuerpo tar.gz, `Content-Type: application/gzip`.
  CLI: `Authorization: Bearer <token de esta web>`, sin sesión ni CSRF; rechaza
  Origin (no es un endpoint para navegadores con bearer). También permite subida
  desde UI con sesión con permiso publish, Origin/CSRF y mismo cuerpo binario.
  Label mismo formato slug, máximo 80 caracteres; ref 1–200 caracteres, commit SHA
  hexadecimal completo (40 o 64 caracteres). En upload ref opcional.
  25 MiB comprimidos, 100 MiB tar expandido, 10000 entradas. Formato tar ustar (`tar --format=ustar -czf ... -C dist .`). Solo archivos estáticos
  regulares y directorios; nada de enlaces, rutas ocultas/traversal ni tipos tar especiales.
  Requiere index.html raíz. Duplicar etiqueta devuelve 409, nunca sobrescribe.
  Sin ZIP, sincronización GitHub, ejecución de builds ni puente de scroll en este corte.

`Web`: `{id,slug,name,project_id:null|UUID,source:{type,repository?:string},created_by:UUID,created_at:ISO,updated_at:ISO}`.

`Version`: `{id,web_id,label,source:{type,ref},created_at:ISO,state:"propuesta"|"aprobada"|"descartada",size_bytes:number,sha256:string,preview_url:string}`.
La huella se calcula sobre nombres y bytes ordenados, independiente de metadatos tar.
`preview_url` exacta `https://vista.oiksys.example/<slug>/<label>/`.

`Decision`: `{id,actor_id:UUID,created_at:ISO,version_id,from_state,to_state,comment}`.
Auditoría append-only; detalle de versión devuelve todas, de antigua a nueva.
Listas de webs/versiones en orden de creación descendente.

La excepción de operación `GET /healthz` (ruta exacta, sin query) responde antes
del filtro de Host, también en Vista y con Host interno `plane-mcp:8000`; no lee
sesión ni emite cookies. Las demás rutas siguen el aislamiento por Host.
Vista decide por Host antes de cookies/autenticación. Solo GET/HEAD de archivos
permitidos de versiones registradas; rutas sin extensión resuelven `pagina.html`
o `pagina/index.html` (Astro). Resto 404, nunca Set-Cookie, CSP propia sin
conexiones NEXO, formularios, frames o workers. Hashes SHA-256 de scripts inline
calculados por el BFF al servir HTML. NEXO admite frames solo de https://vista.oiksys.example.

Retención: sin borrado automático; versiones aceptadas conservadas. Volumen privado
RW en la carpeta de `NEXO_WEBS_DIR`; la base, en el Postgres de OikSys (#164); las dos instancias comparten el volumen de versiones.
