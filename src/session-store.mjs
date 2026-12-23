// Solo identificadores de sesión en el navegador; tokens cifrados en Postgres (base bff, #164).
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import PAGES, { TRAY_ALL_QUERY } from "../public/_frame/v1/pages.js";

export const randomToken = () => randomBytes(32).toString("base64url");
export const tokenHash = value => createHash("sha256").update(value).digest("hex");
export function equalSecret(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class SessionStore {
  constructor({ db, key, now = Date.now, ttl = 8 * 3600_000 }) {
    if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error("La clave externa debe contener 32 bytes");
    this.db = db;
    this.now = now;
    this.ttl = ttl;
    this.encryptionKey = Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), "nexo-tokens-v1", 32));
    this.signingKey = Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), "nexo-flow-v1", 32));
  }
  encrypt(value, id) {
    const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", this.encryptionKey, iv);
    cipher.setAAD(Buffer.from(id));
    const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map(b => b.toString("base64url")).join(".");
  }
  decrypt(value, id) {
    const [iv, tag, data] = value.split(".").map(s => Buffer.from(s, "base64url"));
    const cipher = createDecipheriv("aes-256-gcm", this.encryptionKey, iv);
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(data), cipher.final()]).toString("utf8"));
  }
  async create(tokens) {
    const cookie = randomToken(), id = tokenHash(cookie), csrf = randomToken(), expires = this.now() + this.ttl;
    await this.db.run("INSERT INTO sessions (id, tokens, csrf, expires) VALUES ($1, $2, $3, $4)", [id, this.encrypt(tokens, id), csrf, expires]);
    return { cookie, id, tokens, csrf, expires, generation: 0 };
  }
  async get(cookie) {
    if (typeof cookie !== "string" || !/^[\w-]{43}$/.test(cookie)) return null;
    return this.byId(tokenHash(cookie));
  }
  async byId(id) {
    const [row] = await this.db.query("SELECT * FROM sessions WHERE id=$1", [id]);
    if (!row) return null;
    try { return { id, tokens: this.decrypt(row.tokens, id), csrf: row.csrf, expires: row.expires, generation: row.generation,
      refreshOwner: row.refresh_owner, refreshUntil: row.refresh_until }; }
    catch { return null; }
  }
  async active(id) { return (await this.db.query("SELECT 1 FROM sessions WHERE id=$1 AND expires>$2", [id, this.now()])).length === 1; }
  // Un único refresco por sesión entre instancias: gana quien reclama el lease de la generación vista.
  // Un lease vencido con dueño NO se vuelve a reclamar: ese refresh pudo gastarse en el AS (resultado
  // incierto) y repetirlo usaría un token ya rotado. Quien lo encuentra cierra la sesión (server.mjs).
  async claimRefresh(id, generation, owner, lease) {
    return await this.db.run(`UPDATE sessions SET refresh_owner=$3, refresh_until=$4
      WHERE id=$1 AND generation=$2 AND refresh_owner IS NULL`, [id, generation, owner, this.now() + lease]) === 1;
  }
  // Quien no pudo guardar el resultado vence su lease al momento: los demás lo ven incierto sin esperar.
  async abandonRefresh(id, owner) {
    await this.db.run("UPDATE sessions SET refresh_until=0 WHERE id=$1 AND refresh_owner=$2", [id, owner]);
  }
  // Solo escribe quien conserva el lease; si la sesión se borró (logout), no la resucita.
  async finishRefresh(id, owner, tokens) {
    return await this.db.run(`UPDATE sessions SET tokens=$3, generation=generation+1, refresh_owner=NULL, refresh_until=NULL
      WHERE id=$1 AND refresh_owner=$2`, [id, owner, this.encrypt(tokens, id)]) === 1;
  }
  async releaseRefresh(id, owner) {
    await this.db.run("UPDATE sessions SET refresh_owner=NULL, refresh_until=NULL WHERE id=$1 AND refresh_owner=$2", [id, owner]);
  }
  async update(id, tokens) {
    return this.db.run("UPDATE sessions SET tokens=$2 WHERE id=$1", [id, this.encrypt(tokens, id)]);
  }
  async remove(id) { await this.db.run("DELETE FROM sessions WHERE id=$1", [id]); }
  // Retira la sesión y encola lo que la base tiene AHORA, no la copia del llamador: otra instancia pudo
  // rotar el refresh entre su lectura y este borrado. Sin fila, la copia del llamador solo se encola si
  // no hay ya una revocación con ese id: una copia vieja nunca pisa otra más nueva. Una sesión del login
  // propio (provider "oidc") no tiene tokens que revocar; si conectar Plane la convirtió entre la lectura del
  // llamador y este borrado, la fila actual ya trae los de Plane y se encolan (#216, R3).
  async queueRevoke(session) {
    const id = "revoke:" + session.id;
    await this.db.tx(async tx => {
      const [row] = await tx.query("DELETE FROM sessions WHERE id=$1 RETURNING tokens", [session.id]);
      let tokens = session.tokens;
      if (row) try { tokens = this.decrypt(row.tokens, session.id); } catch { /* fila ilegible: se revoca la copia conocida */ }
      if (["oidc", "emergency", "sonda"].includes(tokens?.provider)) return;
      await tx.run("INSERT INTO revocations (id, tokens) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [id, this.encrypt(tokens, id)]);
    });
    return id;
  }
  // Una fila cada vez, justo antes de enviarla y con dueño: el lease (60 s) cubre una sola petición al AS
  // (20 s como mucho), así que no vence a mitad de un lote. Si muere su dueño, otra la reintenta al vencer.
  async claimRevocation(owner, lease = 60_000) {
    const [row] = await this.db.query(`UPDATE revocations SET lease_until=$1, lease_owner=$2 WHERE id = (
      SELECT id FROM revocations WHERE lease_until<=$3 ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id, tokens`, [this.now() + lease, owner, this.now()]);
    return row ? { id: row.id, tokens: this.decrypt(row.tokens, row.id) } : null;
  }
  async pendingRevocations() {
    return (await this.db.query("SELECT * FROM revocations ORDER BY id")).map(row => ({ id: row.id, tokens: this.decrypt(row.tokens, row.id) }));
  }
  async revoked(id, owner) { await this.db.run("DELETE FROM revocations WHERE id=$1 AND lease_owner=$2", [id, owner]); }
  async retryRevocation(id, owner) { await this.db.run("UPDATE revocations SET lease_until=0, lease_owner=NULL WHERE id=$1 AND lease_owner=$2", [id, owner]); }
  signFlow(value) {
    const body = Buffer.from(JSON.stringify(value)).toString("base64url");
    return body + "." + createHmac("sha256", this.signingKey).update(body).digest("base64url");
  }
  readFlow(cookie) {
    if (typeof cookie !== "string" || cookie.length > 2048) return null;
    const [body, signature, extra] = cookie.split(".");
    if (extra || !body || !signature || !equalSecret(signature, createHmac("sha256", this.signingKey).update(body).digest("base64url"))) return null;
    try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return null; }
  }
  async newFlow(state, expires) {
    await this.db.run("DELETE FROM flows WHERE expires<=$1", [this.now()]);
    await this.db.run("DELETE FROM nexo_cancelled_flows WHERE expires<=$1", [this.now()]);
    await this.db.run("INSERT INTO flows VALUES ($1, $2)", [tokenHash(state), expires]);
  }
  async consumeFlow(state) {
    return await this.db.run("DELETE FROM flows WHERE id=$1 AND expires>$2", [tokenHash(state), this.now()]) === 1;
  }
  async cancelFlow(state, until) {
    await this.consumeFlow(state);
    await this.db.run(`INSERT INTO nexo_cancelled_flows VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET expires=excluded.expires`, [tokenHash(state), until]);
  }
  async flowCancelled(state) {
    return (await this.db.query("SELECT 1 FROM nexo_cancelled_flows WHERE id=$1", [tokenHash(state)])).length === 1;
  }
}

// Check the local return path on both sides of sign-in. Bandeja's canonical Todo URL is the only query allowed.
export function safeNext(value) {
  if (value === PAGES.tray + TRAY_ALL_QUERY) return value;
  return typeof value === "string" && value.length <= 200 && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\/?$/.test(value)
    && !/^\/shell\/?$/.test(value) ? value : null;
}
