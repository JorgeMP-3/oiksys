// El BFF como suscriptor de Eventos (oiksys.eventos.v1, oiksys-app#672, F2 del plan del tejido).
//
// - Recibir: POST /internal/eventos/v1/recibir, solo por el listener interno (peer «proxy»; el proxy deja pasar solo a
//   las ranuras de Eventos) y con la firma de Standard Webhooks de la suscripción (§7 y §8 del contrato). Guarda el
//   aviso fino (tipo, cliente y su oiksys.ref) y responde 2xx; lo repetido por `webhook-id` y suscripción y lo atrasado por
//   `secuencia` no tienen efecto.
// - Enseñar: GET /api/inicio/avisos, con la sesión. El permiso se comprueba al leer, no al recibir: solo salen los
//   clientes que esa persona puede `leer` en la app del tipo (oiksys.permisos.v1), y nunca un aviso sin cliente.
//
// Apagado (OIKSYS_BFF_EVENTOS=0, por defecto) las dos rutas dan 404 y no se escribe nada; solo se poda lo que quedara
// de cuando estuvo encendido, a los 30 días.
import { createHmac, timingSafeEqual } from "node:crypto";
import { CLIENT_ID } from "./clientes.mjs";

export const SCHEMA = "oiksys.eventos.v1";
export const AVISOS_SCHEMA = "oiksys.bff.avisos.v1";
export const SECRETOS_SCHEMA = "oiksys.eventos.secretos.v1";
export const RECIBIR = "/internal/eventos/v1/recibir";
export const MAX_SOBRE = 16 * 1024;
export const TOLERANCIA_S = 5 * 60;
// 30 días: lo mínimo para descartar repetidos (§8.5), más que los ~3 días de reintentos. El Inicio enseña 7.
export const RETENCION_MS = 30 * 24 * 3600 * 1000;
export const VENTANA_MS = 7 * 24 * 3600 * 1000;
// La poda por su cuenta, como mucho una vez por hora: así la retención se cumple también con el flag apagado.
export const PODA_CADA_MS = 3600 * 1000;
export const MAX_GRUPOS = 8;
const EVENTO_ID = /^ev_[0-9a-hjkmnp-tv-z]{26}$/, SUSCRIPCION = /^[a-z0-9-]{3,64}$/;
const UUID_V = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/, INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const TIPO = /^[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*$/;
const ENTIDAD_ID = /^[a-z]+:[A-Za-z0-9._:-]{1,200}$|^cl_[0-9a-hjkmnp-tv-z]{26}$/;

const fecha = v => typeof v === "string" && FECHA.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
// Lo que el Inicio sabe enseñar. `app` es la de oiksys.permisos.v1 que gobierna leer el tipo (§11 del contrato);
// `detalle` copia de `datos` solo lo que se pinta, ya validado. Un tipo que no está aquí se acepta y no se enseña.
// `suscripcion` ata el tipo a la suscripción del BFF que lo trae (modulos/eventos/suscripciones.toml): llegado por
// otra, se acepta y no se enseña. Así «bff-inicio-anuncios apagada» no depende solo de que Eventos reparta bien.
export const TIPOS = {
  "crm.resultados.actualizados@1": {
    suscripcion: "bff-inicio-crm", app: "crm", titulo: "Resultados del CRM actualizados",
    detalle: d => ({ origen: ["manual", "crmnav"].includes(d?.origen) ? d.origen : null,
      desde: fecha(d?.desde) ? d.desde : null, hasta: fecha(d?.hasta) ? d.hasta : null }),
    // El CRM aún no tiene una página por cliente: se abre el módulo.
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

// Standard Webhooks: el secreto es lo que sigue a `whsec_`, en base64.
export function clave(secreto) {
  if (typeof secreto !== "string" || !secreto.startsWith("whsec_")) throw new Error("secreto");
  const texto = secreto.slice(6), bytes = Buffer.from(texto, "base64");
  if (!bytes.length || bytes.toString("base64") !== texto) throw new Error("secreto");
  return bytes;
}
export function firmar(secreto, id, timestamp, cuerpo) {
  return "v1," + createHmac("sha256", clave(secreto)).update(`${id}.${timestamp}.`).update(cuerpo).digest("base64");
}
// true si alguna entrada `v1,` de la cabecera coincide con alguno de los secretos (rotación: hasta dos de cada lado).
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

// El fichero de secretos del BFF (OIKSYS_BFF_EVENTOS_SECRETOS_FILE, lo pone quien opera el servidor): la misma forma que el de Eventos,
// solo con las suscripciones cuyo destino es el BFF. Uno o dos `whsec_` de 32 bytes por suscripción.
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

// El sobre (§2): lo que el BFF necesita, comprobado. Lo que no conoce lo ignora (§8.8). null si no vale.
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
  // oiksys.ref (oiksys.modelo.v1 §4): tipo, id y cliente. Ni nombres ni cifras.
  const ref = { tipo: e.tipo, id: e.id, ...(e.cliente ? { cliente: e.cliente } : {}) };
  return { id: sobre.id, tipo: sobre.tipo, version_tipo: sobre.version_tipo, cliente: e.cliente, ref, entidad_id: e.id,
    secuencia: sobre.secuencia, ocurrido_en: Date.parse(sobre.ocurrido_en),
    // Se enseña solo un tipo conocido y con cliente: sin cliente no hay permiso que comprobar.
    conocido: Boolean(tipo && e.cliente), detalle: tipo ? tipo.detalle(sobre.datos) : {} };
}

export class EventosStore {
  constructor(db, permisos, now = Date.now) { this.db = db; this.permisos = permisos; this.now = now; this.podadoEn = -Infinity; }
  // «guardado», «repetido» (mismo id y suscripción) o «atrasado» (secuencia no mayor que la última de ese tipo y entidad en esa
  // suscripción). Lo atrasado, lo desconocido y lo que llega por una suscripción que no es la del tipo se guardan sin
  // enseñar: así un reintento del mismo id también se reconoce.
  async recibir(aviso, suscripcion) {
    return this.db.tx(async tx => {
      // En fila por entidad: dos entregas de la misma entidad no deciden «atrasado» a la vez.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.eventos:' || $1 || ':' || $2))", [aviso.tipo, aviso.entidad_id]);
      if ((await tx.query("SELECT 1 FROM eventos_avisos WHERE id=$1 AND suscripcion=$2", [aviso.id, suscripcion])).length) return "repetido";
      let mostrar = aviso.conocido && TIPOS[`${aviso.tipo}@${aviso.version_tipo}`].suscripcion === suscripcion, efecto = "guardado";
      if (aviso.secuencia !== null) {
        // Solo cuenta lo llegado por la misma suscripción: lo de otra no puede dejar atrasado lo que sí le toca.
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
      // Retención corta, en la misma escritura: nada de un temporizador más.
      await tx.run("DELETE FROM eventos_avisos WHERE recibido_en < $1", [ahora - RETENCION_MS]);
      return efecto;
    });
  }
  // La retención sin depender de que llegue algo ni del flag: el BFF la llama desde su temporizador (oiksys-app#691).
  // Filas borradas, o 0 si ya podó hace menos de una hora.
  async podar() {
    const ahora = this.now();
    if (ahora - this.podadoEn < PODA_CADA_MS) return 0;
    const borradas = await this.db.run("DELETE FROM eventos_avisos WHERE recibido_en < $1", [ahora - RETENCION_MS]);
    this.podadoEn = ahora;
    return borradas;
  }
  // Los avisos de los 7 últimos días que esta persona puede leer, agrupados por cliente y tipo (el más reciente
  // manda). El alcance se lee ahora, con oiksys.permisos.v1: quitar un cliente a alguien lo quita de su Inicio ya.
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

// eventos: { secretos: Map<suscripción, [whsec_…]> } o null (apagado: 404). isProxy(req): la conexión viene del peer
// «proxy». Responde 200 con el efecto; 401 sin firma válida; 400 con un sobre que no cumple. Cualquier otro error, 503:
// Eventos reintenta y no se pierde nada.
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
