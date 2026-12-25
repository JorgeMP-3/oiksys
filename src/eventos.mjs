// The BFF as a subscriber of Eventos (oiksys.eventos.v1, oiksys-app#672).
// - Receive: POST /internal/eventos/v1/recibir, only through the internal listener (peer «proxy»; the proxy only lets
//   the slots of Eventos through) and with the Standard Webhooks signature of the subscription (§7 and §8 of the
//   contract). It stores the thin notice (type, client and its oiksys.ref) and answers 2xx; what is repeated by
//   `webhook-id` and subscription, and what is late by `secuencia`, have no effect.
// - Show: GET /api/inicio/avisos, with the session. The permission is checked when reading, not when receiving: only
//   the clients that person may `leer` in the app of the type come out (oiksys.permisos.v1), and never a notice with no
//   client.
// Off (OIKSYS_BFF_EVENTOS=0, by default) both paths give 404 and nothing is written; only what was left from when it
// was on is pruned, after 30 days.
import { createHmac, timingSafeEqual } from "node:crypto";
import { CLIENT_ID } from "./clientes.mjs";

export const SCHEMA = "oiksys.eventos.v1";
export const NOTICES_SCHEMA = "oiksys.bff.avisos.v1";
export const SECRETS_SCHEMA = "oiksys.eventos.secretos.v1";
export const RECEIVE_PATH = "/internal/eventos/v1/recibir";
export const MAX_ENVELOPE = 16 * 1024;
export const TOLERANCE_S = 5 * 60;
// 30 days: the minimum to discard repeated ones (§8.5), more than the ~3 days of retries. Inicio shows 7.
export const RETENTION_MS = 30 * 24 * 3600 * 1000;
export const WINDOW_MS = 7 * 24 * 3600 * 1000;
// The pruning by itself, once an hour at most: so the retention is kept with the flag off too.
export const PRUNE_EVERY_MS = 3600 * 1000;
export const MAX_GROUPS = 8;
const EVENT_ID = /^ev_[0-9a-hjkmnp-tv-z]{26}$/, SUBSCRIPTION = /^[a-z0-9-]{3,64}$/;
const UUID_V = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/, INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const TYPE_NAME = /^[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*$/;
const ENTITY_ID = /^[a-z]+:[A-Za-z0-9._:-]{1,200}$|^cl_[0-9a-hjkmnp-tv-z]{26}$/;

const isDate = v => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
// What Inicio knows how to show. `app` is that of oiksys.permisos.v1 that governs reading the type (§11 of the
// contract); `detalle` copies from `datos` only what is painted, already validated. A type that is not here is accepted
// and not shown. `suscripcion` ties the type to the BFF's subscription that brings it
// (modulos/eventos/suscripciones.toml): if it arrives through another, it is accepted and not shown. So
// «bff-inicio-anuncios off» does not depend only on Eventos delivering well.
export const TYPES = {
  "crm.resultados.actualizados@1": {
    suscripcion: "bff-inicio-crm", app: "crm", titulo: "Resultados del CRM actualizados",
    detalle: d => ({ origen: ["manual", "crmnav"].includes(d?.origen) ? d.origen : null,
      desde: isDate(d?.desde) ? d.desde : null, hasta: isDate(d?.hasta) ? d.hasta : null }),
    // The CRM has no page per client yet: the module is opened.
    enlace: () => "/crm/",
  },
  "anuncios.cliente.hueco_crm_detectado@1": {
    suscripcion: "bff-inicio-anuncios", app: "anuncios", accion: "editar", titulo: "Meta ≠ CRM: faltan leads en el CRM",
    detalle: d => ({ desde: isDate(d?.desde) ? d.desde : null, hasta: isDate(d?.hasta) ? d.hasta : null }),
    enlace: client => "/anuncios/?" + new URLSearchParams({ cliente: client }),
  },
  "anuncios.anuncio.detectado@1": {
    suscripcion: "bff-inicio-anuncios", app: "anuncios", titulo: "Anuncio nuevo en Meta",
    detalle: d => ({ con_encargo: typeof d?.con_encargo === "boolean" ? d.con_encargo : null }),
    enlace: (client, ref) => {
      const params = new URLSearchParams({ cliente: client }), uuid = ref.id.startsWith("anuncios:") ? ref.id.slice(9) : "";
      if (UUID_V.test(uuid)) params.set("anuncio", uuid);
      return "/anuncios/?" + params;
    },
  },
};
export const APPS = [...new Set(Object.values(TYPES).map(t => t.app))];

const fail = (status, code) => { throw Object.assign(new Error(code), { status, code, expected: true }); };
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);

// Standard Webhooks: the secret is what follows `whsec_`, in base64.
export function clave(secret) {
  if (typeof secret !== "string" || !secret.startsWith("whsec_")) throw new Error("secreto");
  const text = secret.slice(6), bytes = Buffer.from(text, "base64");
  if (!bytes.length || bytes.toString("base64") !== text) throw new Error("secreto");
  return bytes;
}
export function sign(secret, id, timestamp, body) {
  return "v1," + createHmac("sha256", clave(secret)).update(`${id}.${timestamp}.`).update(body).digest("base64");
}
// true if some `v1,` entry of the header matches one of the secrets (rotation: up to two on each side).
export function verify(secrets, { id, timestamp, firma: signature }, body, nowMs) {
  if (typeof id !== "string" || !/^\d{1,12}$/.test(timestamp ?? "") || typeof signature !== "string" || signature.length > 1024) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - Number(timestamp)) > TOLERANCE_S) return false;
  const signatures = signature.split(" ").filter(e => e.startsWith("v1,")).map(e => Buffer.from(e.slice(3), "base64")).filter(b => b.length === 32);
  let ok = false;
  for (const secret of secrets) {
    const expected = createHmac("sha256", clave(secret)).update(`${id}.${timestamp}.`).update(body).digest();
    for (const given of signatures) ok = timingSafeEqual(expected, given) || ok;
  }
  return ok;
}

// The BFF's file of secrets (OIKSYS_BFF_EVENTOS_SECRETOS_FILE, put by whoever operates the server): the same shape as
// that of Eventos, only with the subscriptions whose destination is the BFF. One or two `whsec_` of 32 bytes for each
// subscription.
export function parseSecrets(text) {
  const data = JSON.parse(text);
  if (!plain(data) || data.schema !== SECRETS_SCHEMA || Object.keys(data).length !== 2 || !plain(data.suscripciones)
    || !Object.keys(data.suscripciones).length) throw new Error("secretos de eventos inválidos");
  const out = new Map();
  for (const [id, values] of Object.entries(data.suscripciones)) {
    if (!SUBSCRIPTION.test(id) || !Array.isArray(values) || values.length < 1 || values.length > 2 || new Set(values).size !== values.length)
      throw new Error("secretos de eventos inválidos");
    for (const v of values) { let n = 0; try { n = clave(v).length; } catch {} if (n !== 32) throw new Error("secretos de eventos inválidos"); }
    out.set(id, [...values]);
  }
  return out;
}

// The envelope (§2): what the BFF needs, checked. It ignores what it does not know (§8.8). null if it is not valid.
export function readEnvelope(envelope, webhookId) {
  if (!plain(envelope) || envelope.schema_version !== SCHEMA || !EVENT_ID.test(envelope.id ?? "") || envelope.id !== webhookId) return null;
  if (typeof envelope.tipo !== "string" || !TYPE_NAME.test(envelope.tipo) || !Number.isSafeInteger(envelope.version_tipo) || envelope.version_tipo < 1) return null;
  const e = envelope.entidad;
  if (!plain(e) || typeof e.tipo !== "string" || !/^[a-z_]{1,40}$/.test(e.tipo) || typeof e.id !== "string" || !ENTITY_ID.test(e.id)) return null;
  if (!(e.cliente === null || (typeof e.cliente === "string" && CLIENT_ID.test(e.cliente)))) return null;
  if (!(envelope.secuencia === null || (Number.isSafeInteger(envelope.secuencia) && envelope.secuencia >= 0))) return null;
  if (typeof envelope.ocurrido_en !== "string" || !INSTANT.test(envelope.ocurrido_en) || Number.isNaN(Date.parse(envelope.ocurrido_en))) return null;
  if (!plain(envelope.datos)) return null;
  const clave_ = `${envelope.tipo}@${envelope.version_tipo}`, type = TYPES[clave_];
  // oiksys.ref (oiksys.modelo.v1 §4): type, id and client. No names or figures.
  const ref = { tipo: e.tipo, id: e.id, ...(e.cliente ? { cliente: e.cliente } : {}) };
  return { id: envelope.id, tipo: envelope.tipo, version_tipo: envelope.version_tipo, cliente: e.cliente, ref, entidad_id: e.id,
    secuencia: envelope.secuencia, ocurrido_en: Date.parse(envelope.ocurrido_en),
    // Only a known type with a client is shown: with no client there is no permission to check.
    conocido: Boolean(type && e.cliente), detalle: type ? type.detalle(envelope.datos) : {} };
}

export class EventsStore {
  constructor(db, permissions, now = Date.now) { this.db = db; this.permisos = permissions; this.now = now; this.prunedAt = -Infinity; }
  // «guardado», «repetido» (the same id and subscription) or «atrasado» (a sequence not greater than the last one of
  // that type and entity in that subscription). What is late, unknown or arrives through a subscription that is not
  // that of the type is stored without being shown: so a retry of the same id is recognized too.
  async recibir(notice, subscription) {
    return this.db.tx(async tx => {
      // One by one for each entity: two deliveries of the same entity do not decide «atrasado» at the same time.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.eventos:' || $1 || ':' || $2))", [notice.tipo, notice.entidad_id]);
      if ((await tx.query("SELECT 1 FROM eventos_avisos WHERE id=$1 AND suscripcion=$2", [notice.id, subscription])).length) return "repetido";
      let show = notice.conocido && TYPES[`${notice.tipo}@${notice.version_tipo}`].suscripcion === subscription, effect = "guardado";
      if (notice.secuencia !== null) {
        // Only what arrived through the same subscription counts: that of another cannot make late what does belong to
        // it.
        const [{ ultima: last }] = await tx.query(`SELECT max(secuencia) AS ultima FROM eventos_avisos
          WHERE tipo=$1 AND entidad_id=$2 AND suscripcion=$3 AND secuencia IS NOT NULL`, [notice.tipo, notice.entidad_id, subscription]);
        if (last !== null && Number(last) >= notice.secuencia) { show = false; effect = "atrasado"; }
      }
      const at = this.now();
      const inserted = await tx.query(`INSERT INTO eventos_avisos (id, suscripcion, tipo, version_tipo, cliente, ref, entidad_id, secuencia, detalle,
        mostrar, ocurrido_en, recibido_en) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id, suscripcion) DO NOTHING RETURNING id`,
        [notice.id, subscription, notice.tipo, notice.version_tipo, notice.cliente, JSON.stringify(notice.ref), notice.entidad_id,
          notice.secuencia, JSON.stringify(notice.detalle), show, notice.ocurrido_en, at]);
      if (!inserted.length) return "repetido";
      // Short retention, in the same write: no further timer.
      await tx.run("DELETE FROM eventos_avisos WHERE recibido_en < $1", [at - RETENTION_MS]);
      return effect;
    });
  }
  // The retention, without depending on something arriving or on the flag: the BFF calls it from its timer
  // (oiksys-app#691). Deleted rows, or 0 if it pruned less than an hour ago.
  async podar() {
    const at = this.now();
    if (at - this.prunedAt < PRUNE_EVERY_MS) return 0;
    const deleted = await this.db.run("DELETE FROM eventos_avisos WHERE recibido_en < $1", [at - RETENTION_MS]);
    this.prunedAt = at;
    return deleted;
  }
  // The notices of the last 7 days that this person may read, grouped by client and type (the newest wins). The scope
  // is read now, with oiksys.permisos.v1: taking a client away from somebody takes it out of their Inicio at once.
  async inicio(personId) {
    const scope = new Map();
    // Only consult edit permissions when a visible CRM gap event exists in the window.
    const hasGap = (await this.db.query(`SELECT 1 FROM eventos_avisos
      WHERE mostrar AND tipo=$1 AND version_tipo=1 AND ocurrido_en >= $2 LIMIT 1`,
      ["anuncios.cliente.hueco_crm_detectado", this.now() - WINDOW_MS])).length > 0;
    for (const type of Object.values(TYPES)) {
      const action = type.accion ?? "leer", clave = `${type.app}:${action}`;
      if (action === "editar" && !hasGap) { scope.set(clave, []); continue; }
      if (!scope.has(clave)) scope.set(clave, (await this.permisos.clients(personId, type.app, action)).clientes);
    }
    const filters = [], params = [this.now() - WINDOW_MS];
    for (const [clave_, type] of Object.entries(TYPES)) {
      const clients = scope.get(`${type.app}:${type.accion ?? "leer"}`);
      if (!clients.length) continue;
      const [name, version] = clave_.split("@");
      params.push(name, Number(version), clients);
      filters.push(`(a.tipo = $${params.length - 2} AND a.version_tipo = $${params.length - 1} AND a.cliente = ANY($${params.length}))`);
    }
    if (!filters.length) return { schema_version: NOTICES_SCHEMA, avisos: [], hay_mas: false };
    const rows = await this.db.query(`SELECT a.tipo, a.version_tipo, a.cliente, c.name AS nombre, count(DISTINCT a.id)::int AS cuantos,
        max(a.ocurrido_en) AS ultimo, (array_agg(a.ref ORDER BY a.ocurrido_en DESC, a.id))[1] AS ref,
        (array_agg(a.detalle ORDER BY a.ocurrido_en DESC, a.id))[1] AS detalle
      FROM eventos_avisos a JOIN oiksys_clients c ON c.id = a.cliente AND c.state = 'active'
      WHERE a.mostrar AND a.ocurrido_en >= $1 AND (${filters.join(" OR ")})
      GROUP BY a.tipo, a.version_tipo, a.cliente, c.name ORDER BY ultimo DESC, a.cliente, a.tipo LIMIT ${MAX_GROUPS + 1}`, params);
    const notices = rows.slice(0, MAX_GROUPS).map(f => {
      const type = TYPES[`${f.tipo}@${f.version_tipo}`], ref = JSON.parse(f.ref);
      return { tipo: f.tipo, app: type.app, titulo: type.titulo, cliente: { id: f.cliente, nombre: f.nombre }, ref,
        cuantos: f.cuantos, ultimo_en: new Date(Number(f.ultimo)).toISOString(), detalle: JSON.parse(f.detalle),
        enlace: type.enlace(f.cliente, ref) };
    });
    return { schema_version: NOTICES_SCHEMA, avisos: notices, hay_mas: rows.length > MAX_GROUPS };
  }
}

async function body(req) {
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > MAX_ENVELOPE) fail(413, "too_large"); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
const header = (req, name) => { const v = req.headers[name]; return typeof v === "string" ? v : undefined; };

// eventos: { secretos: Map<subscription, [whsec_…]> } or null (off: 404). isProxy(req): the connection comes from the
// peer «proxy». It answers 200 with the effect; 401 with no valid signature; 400 with an envelope that does not comply.
// Any other error, 503: Eventos retries and nothing is lost.
export function createEventsService({ store, eventos: events, isProxy, now = Date.now }) {
  return async function handleEvents(req, res) {
    const path = (req.url ?? "").split("?")[0];
    if (path !== RECEIVE_PATH) return false;
    try {
      if (!events || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      if (req.method !== "POST") fail(405, "method_not_allowed");
      if (req.url !== path) fail(400, "invalid_request");
      if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(header(req, "content-type") ?? "")) fail(400, "invalid_request");
      const bytes = await body(req), id = header(req, "webhook-id"), subscription = header(req, "oiksys-suscripcion");
      const secrets = typeof subscription === "string" ? events.secretos.get(subscription) : undefined;
      if (!secrets || !verify(secrets, { id, timestamp: header(req, "webhook-timestamp"), firma: header(req, "webhook-signature") }, bytes, now()))
        fail(401, "invalid_signature");
      let envelope;
      try { envelope = JSON.parse(bytes.toString("utf8")); } catch { fail(400, "invalid_event"); }
      const notice = readEnvelope(envelope, id);
      if (!notice) fail(400, "invalid_event");
      const effect = await store.recibir(notice, subscription);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }).end(JSON.stringify({ efecto: effect }));
    } catch (error) {
      const status = error?.expected === true ? error.status : 503;
      if (!res.headersSent) res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      else res.destroy();
    }
    return true;
  };
}
