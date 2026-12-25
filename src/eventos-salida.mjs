// Output of the registry: the envelope is fixed with the version, in the same transaction.
import { createHash, timingSafeEqual } from "node:crypto";
import { newClientId } from "./clientes.mjs";
import { requireOutboxCheckpoint } from "./db.mjs";

export async function emitirCliente(tx, cliente, acciones, actor, at) {
  await requireOutboxCheckpoint(tx);
  const persona = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(actor);
  const sobre = { schema_version: "oiksys.eventos.v1", id: "ev_" + newClientId().slice(3),
    tipo: "oiksys.cliente.cambiado", version_tipo: 2, emisor: "oiksys", origen: "salida",
    entidad: { tipo: "cliente", id: cliente.id, cliente: cliente.id }, secuencia: cliente.version,
    actor: persona ? { tipo: "persona", id: actor, via: "web" } : { tipo: "desconocido", id: null, via: "servicio" },
    ocurrido_en: new Date(at).toISOString(), correlacion: null,
    datos: { acciones, estado: cliente.state, link_version: cliente.plane?.link_version ?? null,
      proyecto_plane: cliente.plane?.project_id ?? null } };
  await tx.run("INSERT INTO eventos_salida (id,tipo,version_tipo,entidad_id,secuencia,sobre) VALUES ($1,$2,$3,$4,$5,$6::jsonb)",
    [sobre.id, sobre.tipo, 2, cliente.id, cliente.version, sobre]);
}

const encode = (txid, seq) => Buffer.from(`${txid}.${seq}`).toString("base64url");
function decode(value) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new Error("invalid_request");
  const text = Buffer.from(value, "base64url").toString("utf8"), m = /^(\d{1,20})\.(\d{1,19})$/.exec(text);
  if (!m || encode(BigInt(m[1]), BigInt(m[2])) !== value) throw new Error("invalid_request");
  const id = BigInt(m[1]), seq = BigInt(m[2]);
  if (id > 18446744073709551615n || seq > 9223372036854775807n) throw new Error("invalid_request");
  return [id, seq];
}
export async function leerSalida(db, desde, limite) {
  if (!Number.isInteger(limite) || limite < 1 || limite > 500) throw new Error("invalid_request");
  return db.tx(async tx => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const poda = await requireOutboxCheckpoint(tx);
    let [id, seq] = desde === null ? [BigInt(poda.txid), BigInt(poda.seq)] : decode(desde);
    if (id < BigInt(poda.txid) || (id === BigInt(poda.txid) && seq < BigInt(poda.seq))) throw new Error("cursor_expired");
    // Issued cursors are below xmin. After a restore they can reach or exceed the new snapshot's xmax.
    if (id >= BigInt(poda.upper_txid)) throw new Error("cursor_expired");
    // Qualify the column so ORDER BY uses xid8, not the text returned for the cursor.
    const rows = await tx.query("SELECT txid::text, seq, sobre FROM eventos_salida WHERE (txid,seq) > ($1::text::xid8,$2::bigint) AND txid < pg_snapshot_xmin(pg_current_snapshot()) ORDER BY eventos_salida.txid,seq LIMIT $3", [String(id), String(seq), limite + 1]);
    const mas = rows.length > limite, page = rows.slice(0, limite);
    if (page.length) { id = BigInt(page.at(-1).txid); seq = BigInt(page.at(-1).seq); }
    const [health] = await tx.query(`SELECT
      least((SELECT count(*) FROM (
        SELECT 1 FROM eventos_salida WHERE (txid,seq) > ($1::text::xid8,$2::bigint)
        AND txid >= pg_snapshot_xmin(pg_current_snapshot()) ORDER BY eventos_salida.txid,seq LIMIT 101
      ) sample), 100)::float8 AS blocked_count,
      COALESCE((SELECT greatest(0, floor(extract(epoch FROM now() - creado_en)))::float8
        FROM eventos_salida WHERE (txid,seq) > ($1::text::xid8,$2::bigint)
        AND txid >= pg_snapshot_xmin(pg_current_snapshot()) ORDER BY eventos_salida.txid,seq LIMIT 1), 0) AS blocked_age_s,
      COALESCE((SELECT greatest(0, floor(extract(epoch FROM now() - creado_en)))::float8
        FROM eventos_salida WHERE (txid,seq) > ($1::text::xid8,$2::bigint)
        ORDER BY eventos_salida.txid,seq LIMIT 1), 0) AS oldest_unread_age_s`, [String(id), String(seq)]);
    const horizon = Object.fromEntries(Object.entries(health).map(([key, value]) => [key, Math.max(0, value)]));
    return { schema_version: "oiksys.eventos.salida.v1", eventos: page.map(r => r.sobre), cursor: encode(id, seq), hay_mas: mas, horizon };
  });
}
export async function podarSalida(db) {
  return db.tx(async tx => {
    await tx.query("LOCK TABLE eventos_salida_poda IN EXCLUSIVE MODE");
    await requireOutboxCheckpoint(tx);
    const [last] = await tx.query("SELECT txid::text, seq FROM eventos_salida WHERE creado_en < now() - interval '30 days' AND txid < pg_snapshot_xmin(pg_current_snapshot()) ORDER BY eventos_salida.txid DESC, seq DESC LIMIT 1");
    if (!last) return;
    await tx.run("DELETE FROM eventos_salida WHERE (txid,seq) <= ($1::text::xid8,$2::bigint)", [last.txid, last.seq]);
    await tx.run("UPDATE eventos_salida_poda SET txid=$1::text::xid8, seq=$2", [last.txid, last.seq]);
  });
}
export function createSalidaService({ db, config, isProxy }) {
  let ultimaPoda = 0;
  return async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname !== "/internal/eventos/v1/salida/oiksys") return false;
    const reply = (status, body) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }); res.end(JSON.stringify(body)); return true; };
    const error = (status, code) => reply(status, { error: { code } });
    if (!config || !isProxy || !await Promise.resolve().then(() => isProxy(req, "proxy")).catch(() => false)) return error(404, "not_found");
    if (req.method !== "GET") return error(405, "invalid_request");
    if (!config.hash) return error(503, "unavailable");
    const token = /^Bearer ([\x21-\x7e]{1,512})$/.exec(req.headers.authorization ?? "")?.[1];
    const hash = createHash("sha256").update(token ?? "").digest();
    if (!token || !timingSafeEqual(hash, Buffer.from(config.hash, "hex"))) return error(401, "invalid_service");
    const q = url.searchParams, limit = q.get("limite") ?? "100";
    if ([...q.keys()].some(k => !["desde", "limite"].includes(k)) || q.getAll("desde").length > 1 || q.getAll("limite").length > 1 || !/^\d+$/.test(limit)) return error(400, "invalid_request");
    try {
      const result = await leerSalida(db, q.get("desde"), Number(limit));
      if (Date.now() - ultimaPoda > 3600000) { ultimaPoda = Date.now(); await podarSalida(db).catch(() => {}); }
      return reply(200, result);
    } catch (e) {
      if (e.message === "invalid_request") return error(400, e.message);
      if (e.message === "cursor_expired") return error(410, e.message);
      return error(503, "unavailable");
    }
  };
}
