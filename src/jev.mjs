// Jev's reading by the host's producer (oiksys.jev-lectura.v1, #634; contract in
// docs/contracts/oiksys-jev-lectura-v1.md).
// - Settings: the switches of images and frames are settings of the BFF (oiksys.config.v1, group «jev»), with their
//   audit. The producer reads them when each pass starts, with GET /internal/jev/v1/ajustes.
// - State: when it ends, the producer leaves a snapshot of totals (spending, limits and the last result) with PUT
//   /internal/jev/v1/estado. It is telemetry: it is replaced whole, is not audited and cannot change any setting.
// Both paths, only through the internal listener (peer «proxy») and with a service credential with `jev: "productor"`.
// The panel reads the state with GET /api/admin/jev, only whoever administers.
export const JEV_SCHEMA = "oiksys.jev-lectura.v1";
export const STATE_SCHEMA = "oiksys.jev-estado.v1";
export const FRESHNESS_MS = 26 * 3600 * 1000;
export const MAX_BYTES = 4096;
const FUTURE_MS = 5 * 60 * 1000;
const PREFIX = "/internal/jev/v1/", SETTINGS_PATH = PREFIX + "ajustes", STATE_PATH = PREFIX + "estado";

// Closed lists: a new budget or experiment is added here (and in the contract) before the producer sends it.
export const BUDGETS = ["mensual", "visual_mensual", "visual_diario"];
export const EXPERIMENTS = ["fotogramas"];
const RESULTS = ["ok", "aviso", "budget_exhausted"], ORIGINS = ["bff", "ultimo_bueno", "config_json"];
// Nano-USD: exact integers. 10^12 are 1,000 USD, far above any limit.
const NANO_MAX = 10 ** 12;

const fail = (status, code) => { throw Object.assign(new Error(code), { status, code, expected: true }); };
const plain = value => value !== null && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const nano = value => Number.isSafeInteger(value) && value >= 0 && value <= NANO_MAX;
const count = (value, max = 1000) => Number.isSafeInteger(value) && value >= 0 && value <= max;
// An ISO date with a zone: the one written by `date -Is` or by Python with isoformat().
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function validList(value, ids, keys, check) {
  if (!Array.isArray(value) || value.length > ids.length) return false;
  const seen = new Set();
  for (const item of value) {
    if (!exactKeys(item, keys) || !ids.includes(item.id) || seen.has(item.id) || !check(item)) return false;
    seen.add(item.id);
  }
  return true;
}

// The whole document, or null if it does not comply. `now` bounds generado_en: neither in the future nor older than the
// freshness.
export function validState(doc, now) {
  if (!exactKeys(doc, ["schema_version", "generado_en", "pasada", "ajustes", "presupuestos", "experimentos", "resultado"])) return null;
  if (doc.schema_version !== STATE_SCHEMA || typeof doc.generado_en !== "string" || !ISO.test(doc.generado_en)) return null;
  const at = Date.parse(doc.generado_en);
  if (!Number.isFinite(at) || at > now + FUTURE_MS || at < now - FRESHNESS_MS) return null;
  const { pasada: pass, ajustes: settings, resultado: result } = doc;
  if (!exactKeys(pass, ["id", "perfil"]) || typeof pass.id !== "string" || !/^[A-Za-z0-9:._+-]{1,64}$/.test(pass.id)
    || typeof pass.perfil !== "string" || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(pass.perfil)) return null;
  if (!exactKeys(settings, ["origen", "imagenes", "fotogramas"]) || !ORIGINS.includes(settings.origen)
    || typeof settings.imagenes !== "boolean" || typeof settings.fotogramas !== "boolean") return null;
  if (!validList(doc.presupuestos, BUDGETS, ["id", "gastado_nano", "limite_nano", "techo_nano"],
    p => nano(p.gastado_nano) && nano(p.limite_nano) && (p.techo_nano === null || nano(p.techo_nano)))) return null;
  if (!validList(doc.experimentos, EXPERIMENTS, ["id", "gastado_nano", "techo_nano"], e => nano(e.gastado_nano) && nano(e.techo_nano))) return null;
  if (!exactKeys(result, ["estado", "clientes", "agotadas", "fallidas"]) || !RESULTS.includes(result.estado)
    || !count(result.clientes) || !count(result.agotadas, result.clientes) || !count(result.fallidas, result.clientes)) return null;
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
  // What the producer reads: the two switches in force and the version of the settings, from the same snapshot.
  async readSettings() {
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const values = await this.settings.values(tx);
      return { schema_version: JEV_SCHEMA, version: await this.settings.version(tx),
        ajustes: { imagenes: values["jev.imagenes"], fotogramas: values["jev.fotogramas"] } };
    });
  }
  async save(doc) {
    const receivedAt = this.now();
    if (!validState(doc, receivedAt)) fail(400, "invalid_estado");
    await this.db.run(`INSERT INTO jev_estado (id, documento, recibido_en) VALUES (1, $1, $2)
      ON CONFLICT (id) DO UPDATE SET documento = excluded.documento, recibido_en = excluded.recibido_en`, [JSON.stringify(doc), receivedAt]);
    return { schema_version: "oiksys.jev-recibo.v1", recibido_en: receivedAt };
  }
  // For the panel. After more than 26 h, or with no state, no figures come out: only when the last one was.
  async read(actor) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const [row] = await this.db.query("SELECT documento, recibido_en FROM jev_estado WHERE id = 1");
    let doc = null;
    try { doc = row ? JSON.parse(row.documento) : null; } catch {}
    const generatedAt = doc ? Date.parse(doc.generado_en) : NaN;
    const recent = Number.isFinite(generatedAt) && this.now() - generatedAt <= FRESHNESS_MS;
    return { status: 200, body: { schema_version: JEV_SCHEMA, frescura_horas: FRESHNESS_MS / 3600000, reciente: recent,
      generado_en: Number.isFinite(generatedAt) ? doc.generado_en : null, estado: recent ? doc : null } };
  }
}

// services: the Map of parseServices, or null (API off: 404). isProxy(req): the connection comes from the peer «proxy».
export function createJevService({ store, services, isProxy, authenticate }) {
  return async function handleJev(req, res) {
    const path = (req.url ?? "").split("?")[0];
    if (path !== PREFIX.slice(0, -1) && !path.startsWith(PREFIX)) return false;
    try {
      if (!services || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      const route = path === SETTINGS_PATH ? "GET" : path === STATE_PATH ? "PUT" : null;
      if (!route) fail(404, "not_found");
      if (req.method !== route) fail(405, "method_not_allowed");
      const service = authenticate(services, req.headers.authorization);
      if (!service) fail(401, "invalid_service");
      if (service.jev !== true) fail(403, "scope_forbidden");
      if (req.url !== path) fail(400, "invalid_request");
      const result = route === "GET" ? await store.readSettings() : await store.save(await body(req));
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }).end(JSON.stringify(result));
    } catch (error) {
      // Whatever is not an expected error (the database) is 503: the producer falls back to the last good answer.
      const status = error?.expected === true ? error.status : 503;
      if (!res.headersSent) res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      else res.destroy();
    }
    return true;
  };
}
