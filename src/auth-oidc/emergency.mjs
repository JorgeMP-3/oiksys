// Emergency sign-in: the code is only issued by the local command, never over HTTP.
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { IdentityMap } from "./identity-map.mjs";
import { SessionStore, randomToken, tokenHash } from "../session-store.mjs";
import { UUID, RoleStore } from "../roles.mjs";
import { INSTALLATION } from "../installation.mjs";
import { SettingsStore } from "../ajustes.mjs";
import { Membership } from "../membership.mjs";

// The command reads the same live classification as redemption. It must never switch the portal's current mode.
export function issueForInstallation(db, config, userId) {
  const settings = new SettingsStore(db, config.matrix);
  const roles = new RoleStore(db, config.matrix, config.ownerIds, Date.now, settings);
  roles.membership = new Membership(db, config.membershipMode);
  return emit({ db, roles, userId });
}

export async function emergencyPerson(db, roles, id) {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const mode = await roles.membership?.current(db);
  const [row] = await db.query(`SELECT u.id, i.name, ${mode === '1' ? 'NULL AS is_guest' : 'i.is_guest'} FROM oiksys_users u
    JOIN identities i ON i.user_id=u.id WHERE u.id=$1 AND u.status='active'`, [id]);
  const guest = mode === '1' ? await roles.membership.resolve(id, null, db, false, mode) : row ? Boolean(row.is_guest) : null;
  if (!row || guest !== false) return null;
  const identity = { id: row.id, display_name: row.name, is_guest: false, plane_role: null, projects: [] };
  const effective = await roles.effective(identity, db);
  return effective.can_manage_roles ? { ...identity, ...effective } : null;
}

async function locked(db, fn) {
  return db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
    return fn(tx);
  });
}

// Each issuance has a non-secret reference, printed apart from the link, stored with the code, the session and the
// audit rows. With it, one issuance is read, its session closed or its unused code revoked; nothing else is touched.
export const REFERENCE = /^emg_[0-9a-f]{16}$/;
const newReference = () => "emg_" + randomBytes(8).toString("hex");

// Expired code rows go, and their issuances record it: a missing code is then known to be expired, not unknown.
async function purgeExpired(tx, at) {
  const purged = (await tx.query("DELETE FROM emergency_codes WHERE expires<=$1 RETURNING issuance", [at])).map(r => r.issuance).filter(Boolean);
  if (purged.length) await tx.run("UPDATE emergency_issuances SET code_purged_at=$2 WHERE id = ANY($1) AND code_purged_at IS NULL", [purged, at]);
}

export async function emit({ db, roles, userId, now = Date.now }) {
  return locked(db, async tx => {
    if (!await emergencyPerson(tx, roles, userId)) throw new Error("persona no activa o sin administración");
    const code = randomToken(), expires = now() + 600_000, reference = newReference();
    await purgeExpired(tx, now());
    await tx.run(`INSERT INTO emergency_issuances (id, user_id, code_id, issued_at, code_expires) VALUES ($1,$2,$3,$4,$5)`,
      [reference, userId, tokenHash(code), now(), expires]);
    await tx.run("INSERT INTO emergency_codes (id, user_id, expires, issuance) VALUES ($1,$2,$3,$4)", [tokenHash(code), userId, expires, reference]);
    await new IdentityMap({ db: tx, now }).audit(tx, "host", "emergency_issued", userId, null, null, null, reference);
    return { code, reference };
  });
}

export async function redeem({ db, roles, key, code, oldSession, now = Date.now }) {
  if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) return null;
  return locked(db, async tx => {
    const [record] = await tx.query("DELETE FROM emergency_codes WHERE id=$1 AND expires>$2 RETURNING user_id, issuance", [tokenHash(code), now()]);
    if (!record) return null;
    if (!await emergencyPerson(tx, roles, record.user_id)) {
      // The code stays consumed (single use) and the refusal is recorded in the same transaction: terminal, no session.
      if (record.issuance) await tx.run(`UPDATE emergency_issuances SET rejected_at=$2
        WHERE id=$1 AND redeemed_at IS NULL AND revoked_at IS NULL AND rejected_at IS NULL`, [record.issuance, now()]);
      return null;
    }
    const store = new SessionStore({ db: tx, key, now });
    if (oldSession) await store.queueRevoke(oldSession);
    const issuance = record.issuance ?? null;
    const session = await store.create({ provider: "emergency", user: { id: record.user_id }, ...(issuance ? { issuance } : {}) });
    // The session is bound to its issuance in the same transaction: a lost response still leaves it closable by reference.
    if (issuance && await tx.run(`UPDATE emergency_issuances SET redeemed_at=$2, session_id=$3
        WHERE id=$1 AND user_id=$4 AND redeemed_at IS NULL AND revoked_at IS NULL`, [issuance, now(), session.id, record.user_id]) !== 1)
      throw new Error("emergency issuance in an ambiguous state");
    await new IdentityMap({ db: tx, now }).audit(tx, "host", "emergency_login", record.user_id, null, null, null, issuance);
    return session;
  });
}

// rejected (code consumed, person refused, no session) · usable · redeemed_open (session live) · closed (redeemed, session gone) · expired (code unused past its expiry, or the
// session past its expiry with its row still there) · revoked. Anything inconsistent is `unknown` and every action refuses it.
async function readIssuance(tx, reference, now) {
  const [row] = await tx.query("SELECT * FROM emergency_issuances WHERE id=$1 FOR UPDATE", [reference]);
  if (!row) return null;
  const codes = (await tx.query("SELECT 1 FROM emergency_codes WHERE id=$1", [row.code_id])).length;
  const [session] = row.session_id ? await tx.query("SELECT expires FROM sessions WHERE id=$1", [row.session_id]) : [];
  const sessions = session ? 1 : 0, redeemed = row.redeemed_at !== null && row.redeemed_at !== undefined;
  let state;
  const set = value => value !== null && value !== undefined;
  if (set(row.revoked_at)) state = codes === 0 ? "revoked" : "unknown";
  else if (set(row.rejected_at)) state = codes === 0 ? "rejected" : "unknown";
  else if (redeemed) state = codes !== 0 ? "unknown" : !session ? "closed" : Number(session.expires) > now ? "redeemed_open" : "expired";
  else if (codes === 1) state = Number(row.code_expires) <= now ? "expired" : "usable";
  // A code row gone without this version purging it was redeemed by another version (the previous image, after a
  // rollback): a session may exist that the issuance does not know. It stays unknown, even after the code's expiry.
  else state = codes === 0 && row.code_purged_at !== null && row.code_purged_at !== undefined ? "expired" : "unknown";
  return { row, report: { issuance: reference, user_id: row.user_id, state, redeemed, code_rows: codes, session_rows: sessions } };
}
const refuse = (report, reason) => { throw Object.assign(new Error(reason), { report }); };

export async function status({ db, reference, now = Date.now }) {
  if (typeof reference !== "string" || !REFERENCE.test(reference)) throw new Error("referencia no válida");
  return locked(db, async tx => {
    const found = await readIssuance(tx, reference, now());
    if (!found) throw new Error("referencia desconocida");
    return found.report;
  });
}

// Closes the one session created from this issuance, also when the browser never got the response. Repeating it is
// harmless: the state stays `closed` and nothing else is removed. Other sessions, of this person too, are not read.
export async function close({ db, reference, now = Date.now }) {
  if (typeof reference !== "string" || !REFERENCE.test(reference)) throw new Error("referencia no válida");
  return locked(db, async tx => {
    const found = await readIssuance(tx, reference, now());
    if (!found) throw new Error("referencia desconocida");
    const { row, report } = found;
    if (report.state === "unknown") refuse(report, "estado ambiguo");
    if (!report.redeemed) refuse(report, "sin canjear: no hay sesión que cerrar");
    const removed = (await tx.query("DELETE FROM sessions WHERE id=$1 RETURNING id", [row.session_id])).length;
    await tx.run("DELETE FROM identity_snapshots WHERE session_id=$1", [row.session_id]);
    // Recorded on the issuance only: a new action would extend oiksys.audit.v1 (#1545 review).
    await tx.run("UPDATE emergency_issuances SET closed_at=$2 WHERE id=$1 AND closed_at IS NULL", [reference, now()]);
    const after = (await readIssuance(tx, reference, now())).report;
    if (after.state !== "closed" || after.session_rows !== 0) refuse(after, "el cierre no se pudo comprobar");
    return { ...after, sessions_removed: removed };
  });
}

// Revokes this issuance's code while it is unused, under the same locks as emit and redeem: exactly one code row, or nothing.
export async function revoke({ db, reference, now = Date.now }) {
  if (typeof reference !== "string" || !REFERENCE.test(reference)) throw new Error("referencia no válida");
  return locked(db, async tx => {
    const found = await readIssuance(tx, reference, now());
    if (!found) throw new Error("referencia desconocida");
    const { row, report } = found;
    if (report.state === "unknown") refuse(report, "estado ambiguo");
    if (report.redeemed) refuse(report, "ya canjeado: cierra su sesión");
    if (report.state !== "usable") return { ...report, codes_removed: 0 };
    const removed = (await tx.query("DELETE FROM emergency_codes WHERE id=$1 AND user_id=$2 AND issuance=$3 RETURNING id",
      [row.code_id, row.user_id, reference])).length;
    if (removed !== 1) refuse(report, "estado ambiguo");
    await tx.run("UPDATE emergency_issuances SET revoked_at=$2 WHERE id=$1 AND revoked_at IS NULL AND redeemed_at IS NULL", [reference, now()]);
    const after = (await readIssuance(tx, reference, now())).report;
    if (after.state !== "revoked") refuse(after, "la revocación no se pudo comprobar");
    return { ...after, codes_removed: removed };
  });
}

// Every issuance that is not terminal, for the rollback gate (#1545 review). It first settles expired codes as emit does,
// because the previous image purges them without recording it. Before returning to an image that does not know
// issuances, with no emission until the slot switch ends: each `usable` one revoked, each `redeemed_open` one closed, and
// this read again with all three lists empty. An `unknown` one cannot be settled here: the rollback stops.
export async function pending({ db, now = Date.now }) {
  return locked(db, async tx => {
    // One instant for the purge and every read: a code expiring in between is never counted expired with its row kept.
    const at = now();
    await purgeExpired(tx, at);
    const report = { usable: [], redeemed_open: [], unknown: [], expired: 0, closed: 0, revoked: 0, rejected: 0 };
    for (const { id } of await tx.query("SELECT id FROM emergency_issuances ORDER BY issued_at, id")) {
      const { state } = (await readIssuance(tx, id, at)).report;
      if (Array.isArray(report[state])) report[state].push(id); else report[state]++;
    }
    return report;
  });
}

// status, close and revoke read only the database: never the session key nor the rest of the configuration. Their output
// is the report line or one of these fixed messages; nothing from the driver or the environment is echoed.
const OPERATIONAL = new Set(["referencia no válida", "referencia desconocida", "esquema sin migrar", "estado ambiguo",
  "sin canjear: no hay sesión que cerrar", "ya canjeado: cierra su sesión", "el cierre no se pudo comprobar", "la revocación no se pudo comprobar"]);
async function openDatabase() {
  const { loadDatabaseConfig } = await import("../config.mjs");
  const { connect } = await import("../db.mjs");
  return connect(await loadDatabaseConfig());
}
export async function operate(action, reference, { open = openDatabase, out = console.log, err = console.error } = {}) {
  let db;
  try {
    db = await open();
    const { ready } = await import("../db.mjs");
    if (!await ready(db)) throw new Error("esquema sin migrar");
    out(JSON.stringify(await action({ db, reference })));
    return 0;
  } catch (error) {
    if (error.report) out(JSON.stringify({ ...error.report, refused: error.message }));
    err(OPERATIONAL.has(error.message) ? error.message : db ? "base no disponible o error interno" : "configuración de la base no disponible");
    return 1;
  } finally { await db?.close().catch(() => {}); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.umask(0o077);
  const [, , first, second] = process.argv, actions = { status, close, revoke };
  const issuing = process.argv.length === 3 && UUID.test(first ?? "");
  if (process.argv.length === 3 && first === "pending") process.exitCode = await operate(pending);
  else if (!issuing && !(process.argv.length === 4 && Object.hasOwn(actions, first) && REFERENCE.test(second ?? ""))) {
    console.error("uso: node src/auth-oidc/emergencia.mjs <id-de-admin>\n     node src/auth-oidc/emergencia.mjs status|close|revoke <emg_…>\n     node src/auth-oidc/emergencia.mjs pending");
    process.exitCode = 2;
  } else if (issuing) {
    const { loadConfig } = await import("../config.mjs");
    const { connect, ready } = await import("../db.mjs");
    const config = await loadConfig(), db = connect(config.database);
    try {
      if (!await ready(db)) throw new Error("esquema sin migrar");
      const { code, reference } = await issueForInstallation(db, config, first);
      // The reference goes to stderr: stdout stays the link alone, which only the browser of the owner receives.
      console.error("referencia: " + reference);
      console.log(INSTALLATION.origin + "/#emergencia=" + code);
    } catch (error) { console.error(error.message); process.exitCode = 1; }
    finally { await db.close(); }
  } else process.exitCode = await operate(actions[first], second);
}
