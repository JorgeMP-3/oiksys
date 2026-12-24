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
export const AVISOS_SCHEMA = "oiksys.bff.avisos.v1";
export const SECRETOS_SCHEMA = "oiksys.eventos.secretos.v1";
export const RECIBIR = "/internal/eventos/v1/recibir";
export const MAX_SOBRE = 16 * 1024;
export const TOLERANCIA_S = 5 * 60;
// 30 days: the minimum to discard repeated ones (§8.5), more than the ~3 days of retries. Inicio shows 7.
export const RETENCION_MS = 30 * 24 * 3600 * 1000;
export const VENTANA_MS = 7 * 24 * 3600 * 1000;
// The pruning by itself, once an hour at most: so the retention is kept with the flag off too.
export const PODA_CADA_MS = 3600 * 1000;
export const MAX_GRUPOS = 8;
const EVENTO_ID = /^ev_[0-9a-hjkmnp-tv-z]{26}$/, SUSCRIPCION = /^[a-z0-9-]{3,64}$/;
const UUID_V = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/, INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const TIPO = /^[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*$/;
const ENTIDAD_ID = /^[a-z]+:[A-Za-z0-9._:-]{1,200}$|^cl_[0-9a-hjkmnp-tv-z]{26}$/;

const fecha = v => typeof v === "string" && FECHA.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
// What Inicio knows how to show. `app` is that of oiksys.permisos.v1 that governs reading the type (§11 of the
// contract); `detalle` copies from `datos` only what is painted, already validated. A type that is not here is accepted
// and not shown. `suscripcion` ties the type to the BFF's subscription that brings it
// (modulos/eventos/suscripciones.toml): if it arrives through another, it is accepted and not shown. So
// «bff-inicio-anuncios off» does not depend only on Eventos delivering well.
export const TIPOS = {
  "crm.resultados.actualizados@1": {
    suscripcion: "bff-inicio-crm", app: "crm", titulo: "Resultados del CRM actualizados",
    detalle: d => ({ origen: ["manual", "crmnav"].includes(d?.origen) ? d.origen : null,
      desde: fecha(d?.desde) ? d.desde : null, hasta: fecha(d?.hasta) ? d.hasta : null }),
    // The CRM has no page per client yet: the module is opened.
    enlace: () => "/crm/",
  },
  "anuncios.cliente.hueco_crm_detectado@1": {
    suscripcion: "bff-inicio-anuncios", app: "anuncios", accion: "editar", titulo: "Meta ≠ CRM: faltan leads en el CRM",
    detalle: d => ({ desde: fecha(d?.desde) ? d.desde : null, hasta: fecha(d?.hasta) ? d.hasta : null }),
    enlace: cliente => "/anuncios/?" + new URLSearchParams({ cliente }),
  },
  "anuncios.anuncio.detectado@1": {
    suscripcion: "bff-inicio-anuncios", app: "anuncios", titulo: "Anuncio nuevo en Meta",
    detalle: d => ({ con_encargo: typeof d?.con_encargo === "boolean" ? d.con_encargo : null }),
    enlace: (cliente, ref) => {
      const params = new URLSearchParams({ cliente }), uuid = ref.id.startsWith("anuncios:") ? ref.id.slice(9) : "";
      if (UUID_V.test(uuid)) params.set("anuncio", uuid);
      return "/anuncios/?" + params;
    },
  },
};
export const APPS = [...new Set(Object.values(TIPOS).map(t => t.app))];

const fail = (status, code) => { throw Object.assign(new Error(code), { status, code, expected: true }); };
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);

// Standard Webhooks: the secret is what follows `whsec_`, in base64.
export function clave(secreto) {
  if (typeof secreto !== "string" || !secreto.startsWith("whsec_")) throw new Error("secreto");
  const texto = secreto.slice(6), bytes = Buffer.from(texto, "base64");
  if (!bytes.length || bytes.toString("base64") !== texto) throw new Error("secreto");
  return bytes;
}
export function firmar(secreto, id, timestamp, cuerpo) {
  return "v1," + createHmac("sha256", clave(secreto)).update(`${id}.${timestamp}.`).update(cuerpo).digest("base64");
}
// true if some `v1,` entry of the header matches one of the secrets (rotation: up to two on each side).
export function verificar(secretos, { id, timestamp, firma }, cuerpo, ahoraMs) {
  if (typeof id !== "string" || !/^\d{1,12}$/.test(timestamp ?? "") || typeof firma !== "string" || firma.length > 1024) return false;
  if (Math.abs(Math.floor(ahoraMs / 1000) - Number(timestamp)) > TOLERANCIA_S) return false;
  const dadas = firma.split(" ").filter(e => e.startsWith("v1,")).map(e => Buffer.from(e.slice(3), "base64")).filter(b => b.length === 32);
  let ok = false;
  for (const secreto of secretos) {
    const esperada = createHmac("sha256", clave(secreto)).update(`${id}.${timestamp}.`).update(cuerpo).digest();
    for (const dada of dadas) ok = timingSafeEqual(esperada, dada) || ok;
  }
  return ok;
}

// The BFF's file of secrets (OIKSYS_BFF_EVENTOS_SECRETOS_FILE, put by whoever operates the server): the same shape as
// that of Eventos, only with the subscriptions whose destination is the BFF. One or two `whsec_` of 32 bytes for each
// subscription.
export function parseSecretos(texto) {
  const datos = JSON.parse(texto);
  if (!plain(datos) || datos.schema !== SECRETOS_SCHEMA || Object.keys(datos).length !== 2 || !plain(datos.suscripciones)
    || !Object.keys(datos.suscripciones).length) throw new Error("secretos de eventos inválidos");
  const out = new Map();
  for (const [id, valores] of Object.entries(datos.suscripciones)) {
    if (!SUSCRIPCION.test(id) || !Array.isArray(valores) || valores.length < 1 || valores.length > 2 || new Set(valores).size !== valores.length)
      throw new Error("secretos de eventos inválidos");
    for (const v of valores) { let n = 0; try { n = clave(v).length; } catch {} if (n !== 32) throw new Error("secretos de eventos inválidos"); }
    out.set(id, [...valores]);
  }
  return out;
}

// The envelope (§2): what the BFF needs, checked. It ignores what it does not know (§8.8). null if it is not valid.
export function leerSobre(sobre, webhookId) {
  if (!plain(sobre) || sobre.schema_version !== SCHEMA || !EVENTO_ID.test(sobre.id ?? "") || sobre.id !== webhookId) return null;
  if (typeof sobre.tipo !== "string" || !TIPO.test(sobre.tipo) || !Number.isSafeInteger(sobre.version_tipo) || sobre.version_tipo < 1) return null;
  const e = sobre.entidad;
  if (!plain(e) || typeof e.tipo !== "string" || !/^[a-z_]{1,40}$/.test(e.tipo) || typeof e.id !== "string" || !ENTIDAD_ID.test(e.id)) return null;
  if (!(e.cliente === null || (typeof e.cliente === "string" && CLIENT_ID.test(e.cliente)))) return null;
  if (!(sobre.secuencia === null || (Number.isSafeInteger(sobre.secuencia) && sobre.secuencia >= 0))) return null;
  if (typeof sobre.ocurrido_en !== "string" || !INSTANTE.test(sobre.ocurrido_en) || Number.isNaN(Date.parse(sobre.ocurrido_en))) return null;
  if (!plain(sobre.datos)) return null;
  const clave_ = `${sobre.tipo}@${sobre.version_tipo}`, tipo = TIPOS[clave_];
  // oiksys.ref (oiksys.modelo.v1 §4): type, id and client. No names or figures.
  const ref = { tipo: e.tipo, id: e.id, ...(e.cliente ? { cliente: e.cliente } : {}) };
  return { id: sobre.id, tipo: sobre.tipo, version_tipo: sobre.version_tipo, cliente: e.cliente, ref, entidad_id: e.id,
    secuencia: sobre.secuencia, ocurrido_en: Date.parse(sobre.ocurrido_en),
    // Only a known type with a client is shown: with no client there is no permission to check.
    conocido: Boolean(tipo && e.cliente), detalle: tipo ? tipo.detalle(sobre.datos) : {} };
}

export class EventosStore {
  constructor(db, permisos, now = Date.now) { this.db = db; this.permisos = permisos; this.now = now; this.podadoEn = -Infinity; }
  // «guardado», «repetido» (the same id and subscription) or «atrasado» (a sequence not greater than the last one of
  // that type and entity in that subscription). What is late, unknown or arrives through a subscription that is not
  // that of the type is stored without being shown: so a retry of the same id is recognized too.
  async recibir(aviso, suscripcion) {
    return this.db.tx(async tx => {
      // One by one for each entity: two deliveries of the same entity do not decide «atrasado» at the same time.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.eventos:' || $1 || ':' || $2))", [aviso.tipo, aviso.entidad_id]);
      if ((await tx.query("SELECT 1 FROM eventos_avisos WHERE id=$1 AND suscripcion=$2", [aviso.id, suscripcion])).length) return "repetido";
      let mostrar = aviso.conocido && TIPOS[`${aviso.tipo}@${aviso.version_tipo}`].suscripcion === suscripcion, efecto = "guardado";
      if (aviso.secuencia !== null) {
        // Only what arrived through the same subscription counts: that of another cannot make late what does belong to
        // it.
        const [{ ultima }] = await tx.query(`SELECT max(secuencia) AS ultima FROM eventos_avisos
          WHERE tipo=$1 AND entidad_id=$2 AND suscripcion=$3 AND secuencia IS NOT NULL`, [aviso.tipo, aviso.entidad_id, suscripcion]);
        if (ultima !== null && Number(ultima) >= aviso.secuencia) { mostrar = false; efecto = "atrasado"; }
      }
      const ahora = this.now();
      const inserted = await tx.query(`INSERT INTO eventos_avisos (id, suscripcion, tipo, version_tipo, cliente, ref, entidad_id, secuencia, detalle,
        mostrar, ocurrido_en, recibido_en) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id, suscripcion) DO NOTHING RETURNING id`,
        [aviso.id, suscripcion, aviso.tipo, aviso.version_tipo, aviso.cliente, JSON.stringify(aviso.ref), aviso.entidad_id,
          aviso.secuencia, JSON.stringify(aviso.detalle), mostrar, aviso.ocurrido_en, ahora]);
      if (!inserted.length) return "repetido";
      // Short retention, in the same write: no further timer.
      await tx.run("DELETE FROM eventos_avisos WHERE recibido_en < $1", [ahora - RETENCION_MS]);
      return efecto;
    });
  }
  // The retention, without depending on something arriving or on the flag: the BFF calls it from its timer
  // (oiksys-app#691). Deleted rows, or 0 if it pruned less than an hour ago.
  async podar() {
    const ahora = this.now();
    if (ahora - this.podadoEn < PODA_CADA_MS) return 0;
    const borradas = await this.db.run("DELETE FROM eventos_avisos WHERE recibido_en < $1", [ahora - RETENCION_MS]);
    this.podadoEn = ahora;
    return borradas;
  }
  // The notices of the last 7 days that this person may read, grouped by client and type (the newest wins). The scope
  // is read now, with oiksys.permisos.v1: taking a client away from somebody takes it out of their Inicio at once.
  async inicio(personaId) {
    const alcance = new Map();
    // Only consult edit permissions when a visible CRM gap event exists in the window.
    const hasGap = (await this.db.query(`SELECT 1 FROM eventos_avisos
      WHERE mostrar AND tipo=$1 AND version_tipo=1 AND ocurrido_en >= $2 LIMIT 1`,
      ["anuncios.cliente.hueco_crm_detectado", this.now() - VENTANA_MS])).length > 0;
    for (const tipo of Object.values(TIPOS)) {
      const accion = tipo.accion ?? "leer", clave = `${tipo.app}:${accion}`;
      if (accion === "editar" && !hasGap) { alcance.set(clave, []); continue; }
      if (!alcance.has(clave)) alcance.set(clave, (await this.permisos.clients(personaId, tipo.app, accion)).clientes);
    }
    const filtros = [], params = [this.now() - VENTANA_MS];
    for (const [clave_, tipo] of Object.entries(TIPOS)) {
      const clientes = alcance.get(`${tipo.app}:${tipo.accion ?? "leer"}`);
      if (!clientes.length) continue;
      const [nombre, version] = clave_.split("@");
      params.push(nombre, Number(version), clientes);
      filtros.push(`(a.tipo = $${params.length - 2} AND a.version_tipo = $${params.length - 1} AND a.cliente = ANY($${params.length}))`);
    }
    if (!filtros.length) return { schema_version: AVISOS_SCHEMA, avisos: [], hay_mas: false };
    const filas = await this.db.query(`SELECT a.tipo, a.version_tipo, a.cliente, c.name AS nombre, count(DISTINCT a.id)::int AS cuantos,
        max(a.ocurrido_en) AS ultimo, (array_agg(a.ref ORDER BY a.ocurrido_en DESC, a.id))[1] AS ref,
        (array_agg(a.detalle ORDER BY a.ocurrido_en DESC, a.id))[1] AS detalle
      FROM eventos_avisos a JOIN oiksys_clients c ON c.id = a.cliente AND c.state = 'active'
      WHERE a.mostrar AND a.ocurrido_en >= $1 AND (${filtros.join(" OR ")})
      GROUP BY a.tipo, a.version_tipo, a.cliente, c.name ORDER BY ultimo DESC, a.cliente, a.tipo LIMIT ${MAX_GRUPOS + 1}`, params);
    const avisos = filas.slice(0, MAX_GRUPOS).map(f => {
      const tipo = TIPOS[`${f.tipo}@${f.version_tipo}`], ref = JSON.parse(f.ref);
      return { tipo: f.tipo, app: tipo.app, titulo: tipo.titulo, cliente: { id: f.cliente, nombre: f.nombre }, ref,
        cuantos: f.cuantos, ultimo_en: new Date(Number(f.ultimo)).toISOString(), detalle: JSON.parse(f.detalle),
        enlace: tipo.enlace(f.cliente, ref) };
    });
    return { schema_version: AVISOS_SCHEMA, avisos, hay_mas: filas.length > MAX_GRUPOS };
  }
}

async function cuerpo(req) {
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > MAX_SOBRE) fail(413, "too_large"); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
const header = (req, name) => { const v = req.headers[name]; return typeof v === "string" ? v : undefined; };

// eventos: { secretos: Map<subscription, [whsec_…]> } or null (off: 404). isProxy(req): the connection comes from the
// peer «proxy». It answers 200 with the effect; 401 with no valid signature; 400 with an envelope that does not comply.
// Any other error, 503: Eventos retries and nothing is lost.
export function createEventosService({ store, eventos, isProxy, now = Date.now }) {
  return async function handleEventos(req, res) {
    const path = (req.url ?? "").split("?")[0];
    if (path !== RECIBIR) return false;
    try {
      if (!eventos || !isProxy) fail(404, "not_found");
      let proxy;
      try { proxy = await isProxy(req, "proxy"); } catch (error) { fail(error.status === 503 ? 503 : 404, error.status === 503 ? "unavailable" : "not_found"); }
      if (proxy !== true) fail(404, "not_found");
      if (req.method !== "POST") fail(405, "method_not_allowed");
      if (req.url !== path) fail(400, "invalid_request");
      if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(header(req, "content-type") ?? "")) fail(400, "invalid_request");
      const bytes = await cuerpo(req), id = header(req, "webhook-id"), suscripcion = header(req, "oiksys-suscripcion");
      const secretos = typeof suscripcion === "string" ? eventos.secretos.get(suscripcion) : undefined;
      if (!secretos || !verificar(secretos, { id, timestamp: header(req, "webhook-timestamp"), firma: header(req, "webhook-signature") }, bytes, now()))
        fail(401, "invalid_signature");
      let sobre;
      try { sobre = JSON.parse(bytes.toString("utf8")); } catch { fail(400, "invalid_event"); }
      const aviso = leerSobre(sobre, id);
      if (!aviso) fail(400, "invalid_event");
      const efecto = await store.recibir(aviso, suscripcion);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }).end(JSON.stringify({ efecto }));
    } catch (error) {
      const status = error?.expected === true ? error.status : 503;
      if (!res.headersSent) res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
        .end(JSON.stringify({ error: { code: status === 503 ? "unavailable" : error.code } }));
      else res.destroy();
    }
    return true;
  };
}
