// La lectura de Jev del productor del host (oiksys.jev-lectura.v1, #634; contrato en docs/contracts/oiksys-jev-lectura-v1.md).
//
// - Ajustes: los interruptores de imágenes y fotogramas son ajustes del BFF (oiksys.config.v1, grupo «jev»), con su
//   auditoría. El productor los lee al empezar cada pasada con GET /internal/jev/v1/ajustes.
// - Estado: al acabar, el productor deja una foto de agregados (gasto, techos y el último resultado) con
//   PUT /internal/jev/v1/estado. Es telemetría: se sustituye entera, no se audita y no puede cambiar ningún ajuste.
//
// Las dos rutas, solo por el listener interno (peer «proxy») y con una credencial de servicio con `jev: "productor"`.
// El panel lee el estado con GET /api/admin/jev, solo quien administra.
export const JEV_SCHEMA = "oiksys.jev-lectura.v1";
export const ESTADO_SCHEMA = "oiksys.jev-estado.v1";
export const FRESCURA_MS = 26 * 3600 * 1000;
export const MAX_BYTES = 4096;
const FUTURO_MS = 5 * 60 * 1000;
const PREFIX = "/internal/jev/v1/", AJUSTES = PREFIX + "ajustes", ESTADO = PREFIX + "estado";

// Cerrados: un presupuesto o un experimento nuevo se añade aquí (y en el contrato) antes de que el productor lo mande.
export const PRESUPUESTOS = ["mensual", "visual_mensual", "visual_diario"];
export const EXPERIMENTOS = ["fotogramas"];
const RESULTADOS = ["ok", "aviso", "budget_exhausted"], ORIGENES = ["bff", "ultimo_bueno", "config_json"];
// Nano-USD: enteros exactos. 10^12 son 1.000 USD, muy por encima de cualquier techo.
const NANO_MAX = 10 ** 12;

const fail = (status, code) => { throw Object.assign(new Error(code), { status, code, expected: true }); };
const plain = value => value !== null && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const nano = value => Number.isSafeInteger(value) && value >= 0 && value <= NANO_MAX;
const count = (value, max = 1000) => Number.isSafeInteger(value) && value >= 0 && value <= max;
// Fecha ISO con zona: la que escribe `date -Is` o Python con isoformat().
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function lista(value, ids, keys, check) {
  if (!Array.isArray(value) || value.length > ids.length) return false;
  const seen = new Set();
  for (const item of value) {
    if (!exactKeys(item, keys) || !ids.includes(item.id) || seen.has(item.id) || !check(item)) return false;
    seen.add(item.id);
  }
  return true;
}

// El documento entero, o null si no cumple. `now` acota generado_en: ni del futuro ni más viejo que la frescura.
export function validEstado(doc, now) {
  if (!exactKeys(doc, ["schema_version", "generado_en", "pasada", "ajustes", "presupuestos", "experimentos", "resultado"])) return null;
  if (doc.schema_version !== ESTADO_SCHEMA || typeof doc.generado_en !== "string" || !ISO.test(doc.generado_en)) return null;
  const at = Date.parse(doc.generado_en);
  if (!Number.isFinite(at) || at > now + FUTURO_MS || at < now - FRESCURA_MS) return null;
  const { pasada, ajustes, resultado } = doc;
  if (!exactKeys(pasada, ["id", "perfil"]) || typeof pasada.id !== "string" || !/^[A-Za-z0-9:._+-]{1,64}$/.test(pasada.id)
    || typeof pasada.perfil !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(pasada.perfil)) return null;
  if (!exactKeys(ajustes, ["origen", "imagenes", "fotogramas"]) || !ORIGENES.includes(ajustes.origen)
    || typeof ajustes.imagenes !== "boolean" || typeof ajustes.fotogramas !== "boolean") return null;
  if (!lista(doc.presupuestos, PRESUPUESTOS, ["id", "gastado_nano", "limite_nano", "techo_nano"],
    p => nano(p.gastado_nano) && nano(p.limite_nano) && (p.techo_nano === null || nano(p.techo_nano)))) return null;
  if (!lista(doc.experimentos, EXPERIMENTOS, ["id", "gastado_nano", "techo_nano"], e => nano(e.gastado_nano) && nano(e.techo_nano))) return null;
  if (!exactKeys(resultado, ["estado", "clientes", "agotadas", "fallidas"]) || !RESULTADOS.includes(resultado.estado)
    || !count(resultado.clientes) || !count(resultado.agotadas, resultado.clientes) || !count(resultado.fallidas, resultado.clientes)) return null;
  return doc;
}

async function body(req) {
  if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) fail(400, "invalid_estado");
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > MAX_BYTES) fail(400, "invalid_estado"); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { fail(400, "invalid_estado"); }
}

export class JevStore {
  constructor(db, settings, now = Date.now) { this.db = db; this.settings = settings; this.now = now; }
  // Lo que lee el productor: los dos interruptores vigentes y la versión de los ajustes, de la misma foto.
  async ajustes() {
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const values = await this.settings.values(tx);
      return { schema_version: JEV_SCHEMA, version: await this.settings.version(tx),
        ajustes: { imagenes: values["jev.imagenes"], fotogramas: values["jev.fotogramas"] } };
    });
  }
  async guardar(doc) {
    const recibido = this.now();
    if (!validEstado(doc, recibido)) fail(400, "invalid_estado");
    await this.db.run(`INSERT INTO jev_estado (id, documento, recibido_en) VALUES (1, $1, $2)
      ON CONFLICT (id) DO UPDATE SET documento = excluded.documento, recibido_en = excluded.recibido_en`, [JSON.stringify(doc), recibido]);
    return { schema_version: "oiksys.jev-recibo.v1", recibido_en: recibido };
  }
  // Para el panel. Con más de 26 h, o sin estado, no salen cifras: solo cuándo fue el último.
  async read(actor) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const [row] = await this.db.query("SELECT documento, recibido_en FROM jev_estado WHERE id = 1");
    let doc = null;
    try { doc = row ? JSON.parse(row.documento) : null; } catch {}
    const generado = doc ? Date.parse(doc.generado_en) : NaN;
    const reciente = Number.isFinite(generado) && this.now() - generado <= FRESCURA_MS;
    return { status: 200, body: { schema_version: JEV_SCHEMA, frescura_horas: FRESCURA_MS / 3600000, reciente,
      generado_en: Number.isFinite(generado) ? doc.generado_en : null, estado: reciente ? doc : null } };
  }
}

// services: el Map de parseServices, o null (API apagada: 404). isProxy(req): la conexión viene del peer «proxy».
export function createJevService({ store, services, isProxy, authenticate }) {
  return async function handleJev(req, res) {
    const path = (req.url ?? "").split("?")[0];
    if (path !== PREFIX.slice(0, -1) && !path.startsWith(PREFIX)) return false;
    try {
      if (!services || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      const route = path === AJUSTES ? "GET" : path === ESTADO ? "PUT" : null;
      if (!route) fail(404, "not_found");
      if (req.method !== route) fail(405, "method_not_allowed");
      const service = authenticate(services, req.headers.authorization);
      if (!service) fail(401, "invalid_service");
      if (service.jev !== true) fail(403, "scope_forbidden");
      if (req.url !== path) fail(400, "invalid_request");
      const result = route === "GET" ? await store.ajustes() : await store.guardar(await body(req));
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }).end(JSON.stringify(result));
    } catch (error) {
      // Lo que no es un error previsto (la base) es 503: el productor cae a lo último bueno.
      const status = error?.expected === true ? error.status : 503;
      if (!res.headersSent) res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      else res.destroy();
    }
    return true;
  };
}
