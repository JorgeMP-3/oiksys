import { randomUUID } from "node:crypto";
import { IdentityError, IdentityMap } from "./identity-map.mjs";
import { SessionStore } from "../session-store.mjs";
import { endAgents } from "../agents-generation.mjs";

// Only the installer knows the original owner address. The immutable firstOwner
// entry supplies the subject even if the live link has since disappeared.
async function target(tx, issuer, owner, firstAdmin, email) {
  if (!email || !firstAdmin) throw new IdentityError("account_not_found");
  if (email === firstAdmin) {
    const [original] = await tx.query(`SELECT user_id, subject FROM oiksys_identity_audit
      WHERE user_id=$1 AND actor=$1 AND issuer=$2 AND action='identity_linked' ORDER BY id LIMIT 1`, [owner, issuer]);
    if (!original || !(await tx.query("SELECT 1 FROM oiksys_users WHERE id=$1 FOR UPDATE", [owner])).length)
      throw new IdentityError("owner_not_found");
    const conflicts = await tx.query(`SELECT 1 FROM oiksys_identities WHERE issuer=$1
      AND ((user_id=$2 AND subject<>$3) OR (subject=$3 AND user_id<>$2)) FOR UPDATE`, [issuer, owner, original.subject]);
    if (conflicts.length) throw new IdentityError("owner_link_conflict");
    return original;
  }
  const matches = await tx.query(`SELECT i.user_id, i.subject FROM oiksys_identities i
    JOIN oiksys_users u ON i.user_id=u.id JOIN invitations v ON v.user_id=i.user_id AND v.subject=i.subject
    WHERE i.issuer=$1 AND u.status='active' AND u.id<>$2 AND v.email=$3 FOR UPDATE OF u, i, v`, [issuer, owner, email]);
  if (matches.length !== 1) throw new IdentityError("active_account_not_found");
  return matches[0];
}

export async function recover(db, config, firstAdmin, email) {
  const [owner] = config.ownerIds, issuer = config.oidc.client.issuer;
  const map = new IdentityMap({ db });
  const locked = fn => db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
    return fn(tx, await target(tx, issuer, owner, firstAdmin, email));
  });
  // Keep one pending recovery, but each explicit operator retry needs a fresh
  // delivery. An earlier link may have expired, been consumed or lost its flow.
  const request = await locked(async (tx, { user_id, subject }) => {
    const [pending] = await tx.query("SELECT * FROM pending_recoveries WHERE user_id=$1", [user_id]);
    const id = randomUUID();
    if (pending) {
      if (pending.issuer !== issuer || pending.subject !== subject) throw new IdentityError("recovery_conflict");
      await tx.run("UPDATE pending_recoveries SET request_id=$1 WHERE user_id=$2", [id, user_id]);
    } else {
      await tx.run("INSERT INTO pending_recoveries VALUES ($1,$2,$3,$4,$5)", [user_id, issuer, subject, id, Date.now()]);
      await map.audit(tx, "host", "recovery_requested", user_id, issuer, subject);
    }
    await new SessionStore({ db: tx, key: config.key }).revokePerson(user_id);
    await endAgents(tx, user_id);
    return id;
  });
  await locked(async (tx, { user_id, subject }) => {
    const [pending] = await tx.query(`SELECT 1 FROM pending_recoveries
      WHERE user_id=$1 AND issuer=$2 AND subject=$3 AND request_id=$4`, [user_id, issuer, subject, request]);
    if (!pending) throw new IdentityError("recovery_conflict");
    const result = await config.accountsGateway.send("recover", { subject, email, solicitud: request });
    if (result?.ok !== true) throw new IdentityError("iam_invalid_response");
    // Include sessions opened and agents connected between attempts. Restore only the configured owner,
    // and only once the gateway confirms that exact subject and registered inbox.
    await new SessionStore({ db: tx, key: config.key }).revokePerson(user_id);
    await endAgents(tx, user_id);
    if (user_id === owner) {
      await map.bind(tx, issuer, subject, owner, "host");
      if (await tx.run("UPDATE oiksys_users SET status='active' WHERE id=$1 AND status='disabled'", [owner]))
        await map.audit(tx, "host", "user_active", owner);
    }
    await map.audit(tx, "host", "recovery_sent", user_id, issuer, subject);
    await tx.run("DELETE FROM pending_recoveries WHERE request_id=$1", [request]);
  });
}
