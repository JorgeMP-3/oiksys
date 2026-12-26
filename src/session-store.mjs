// Only session identifiers in the browser; tokens encrypted in PostgreSQL (database bff, #164).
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
  async create(tokens, ttl = this.ttl) {
    const cookie = randomToken(), id = tokenHash(cookie), csrf = randomToken(), expires = this.now() + ttl;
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
  // A single refresh per session between instances: whoever claims the lease of the generation seen wins. An expired
  // lease with an owner is NOT claimed again: that refresh may have been spent at the AS (an uncertain result) and
  // repeating it would use a token already rotated. Whoever finds it closes the session (server.mjs).
  async claimRefresh(id, generation, owner, lease) {
    return await this.db.run(`UPDATE sessions SET refresh_owner=$3, refresh_until=$4
      WHERE id=$1 AND generation=$2 AND refresh_owner IS NULL`, [id, generation, owner, this.now() + lease]) === 1;
  }
  // Whoever could not store the result makes their lease expire at once: the others see it uncertain without waiting.
  async abandonRefresh(id, owner) {
    await this.db.run("UPDATE sessions SET refresh_until=0 WHERE id=$1 AND refresh_owner=$2", [id, owner]);
  }
  // Only whoever keeps the lease writes; if the session was deleted (sign-out), it does not bring it back.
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
  // Called under the identity lock, in the transaction that removes access.
  // Person IDs live inside the encrypted payload, including the OIDC anchor of a connected session.
  async revokePerson(userId, planeUserId = null) {
    const now = this.now();
    for (const { id, tokens } of await this.db.query("SELECT id, tokens FROM sessions WHERE expires>$1", [now])) {
      let current;
      try { current = this.decrypt(tokens, id); }
      catch {
        // The owner cannot be established. Retire this unusable session as well,
        // without queuing an unreadable token or deleting a concurrent refresh.
        if (await this.db.run("DELETE FROM sessions WHERE id=$1 AND tokens=$2", [id, tokens]))
          await this.db.run("DELETE FROM identity_snapshots WHERE session_id=$1", [id]);
        continue;
      }
      if ((current.oidc?.user_id ?? current.user?.id) !== userId &&
          !(planeUserId && !current.provider && current.user?.id === planeUserId)) continue;
      await this.queueRevoke({ id, tokens: current });
      await this.db.run("DELETE FROM identity_snapshots WHERE session_id=$1", [id]);
    }
    await this.db.run(`WITH removed AS (DELETE FROM emergency_codes WHERE user_id=$1 RETURNING issuance)
      UPDATE emergency_issuances SET revoked_at=$2 WHERE id IN (SELECT issuance FROM removed)`, [userId, now]);
  }
  // Withdraws the session and queues what the database has NOW, not the caller's copy: another instance may have
  // rotated the refresh between their read and this deletion. With no row, the caller's copy is only queued if there is
  // no revocation with that id yet: an old copy never overwrites a newer one. A session of the own login (provider
  // "oidc") has no tokens to revoke; if connecting Plane converted it between the caller's read and this deletion, the
  // current row already brings Plane's and they are queued (#216).
  async queueRevoke(session) {
    const id = "revoke:" + session.id;
    await this.db.tx(async tx => {
      const [row] = await tx.query("DELETE FROM sessions WHERE id=$1 RETURNING tokens", [session.id]);
      let tokens = session.tokens;
      if (row) try { tokens = this.decrypt(row.tokens, session.id); } catch { /* unreadable row: the known copy is revoked */ }
      if (["oidc", "emergency", "sonda"].includes(tokens?.provider)) return;
      await tx.run("INSERT INTO revocations (id, tokens) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [id, this.encrypt(tokens, id)]);
    });
    return id;
  }
  // One row at a time, just before it is sent and with an owner: the lease (60 s) covers a single request to the AS (20
  // s at most), so it does not expire in the middle of a batch. If its owner dies, another retries it when it expires.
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
