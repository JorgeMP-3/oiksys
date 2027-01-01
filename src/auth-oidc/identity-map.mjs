import { forgetPerson } from "../views.mjs";
// OikSys's identity map: verified (issuer, sub) → stable user.id, as in oiksys.identity.v1.
// - Whoever already exists keeps the UUID of their Plane user as user.id; the sub of the identity provider does not
//   replace it.
// - It never links or looks up by address, and signing in creates no people: an administrator gives the link.
// - A link is not reassigned: to change it, it has to be withdrawn first, and that is audited.
// In the bff database of OikSys's PostgreSQL.
import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RUN = /^[A-Za-z0-9._-]{1,64}$/;  // the name of a run of the adoption kit
const ISSUER = /^https:\/\/[a-z0-9.-]+(?::\d+)?\/[\x21-\x7e]*$/;
// The shape of an address, not a validation: the one accepted by the client in Anuncios (`directorio_correo._email`),
// which invalidates the whole list if a single one does not comply. Printable ASCII, 254 at most, a single @ with both
// parts and a dot in the domain, without the characters that a mail header would treat apart. Anything else goes to
// sin_correo.
const EMAIL = /^[\x21-\x3f\x41-\x7e]+@[\x21-\x3f\x41-\x7e]+\.[\x21-\x3f\x41-\x7e]+$/;
const shapedEmail = value => typeof value === "string" && value.length <= 254 && EMAIL.test(value) && !/[<>(),;:"\\[\]]/.test(value);

export class IdentityError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const check = (ok, code) => { if (!ok) throw new IdentityError(code); };
const validKey = (issuer, subject) => check(typeof issuer === "string" && issuer.length <= 255 && ISSUER.test(issuer)
  && typeof subject === "string" && subject.length > 0 && subject.length <= 255 && !/[\x00-\x1f]/.test(subject), "invalid_identity");
const validActor = actor => check(typeof actor === "string" && UUID.test(actor), "invalid_actor");

export class IdentityMap {
  constructor({ db, now = Date.now, owners = new Set() }) { this.db = db; this.now = now; this.owners = owners; }
  // The writes of the map are serialized between instances.
  tx(fn) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      return fn(tx);
    });
  }
  // `issuance`: the non-secret reference of an emergency issuance, on its own rows only.
  async audit(q, actor, action, user_id, issuer = null, subject = null, plane_user_id = null, issuance = null, departure = null) {
    await q.run(`INSERT INTO oiksys_identity_audit (at, actor, action, issuer, subject, user_id, plane_user_id, issuance, departure)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [this.now(), actor, action, issuer, subject, user_id, plane_user_id, issuance, departure]);
  }

  // Sign-in: only an existing link of an active person. null = there is no session (and nothing is created).
  // `generation` is that of the resolved link: what this sign-in writes afterwards (the address) is tied to it.
  async resolve(issuer, subject, { anchor, lock = false } = {}) {
    validKey(issuer, subject);
    // Inside a write, keep the link until commit. A withdrawal (DELETE) conflicts with KEY SHARE.
    const read = () => this.db.query(`SELECT u.id, u.plane_user_id, i.generation, i.last_seen
      FROM oiksys_identities i JOIN oiksys_users u ON u.id = i.user_id
      WHERE i.issuer = $1 AND i.subject = $2 AND u.status = 'active' ${lock ? "FOR KEY SHARE OF i" : ""}`, [issuer, subject]);
    let [row] = await read();
    // An old session must not mark the replacement link as used. Earlier sessions only carry the person.
    if (!row || (anchor && (row.id !== anchor.user_id || (anchor.generation !== undefined && row.generation !== anchor.generation)))) return null;
    const at = this.now();
    if (!lock && (row.last_seen === null || at - row.last_seen >= 60_000)) {
      // The first entry must be recorded before answering. Later, only one request needs the row.
      // Check the observed timestamp again under the lock, also if a faster request already committed.
      const [marked] = await this.db.query(`WITH due AS (
        SELECT i.issuer, i.subject FROM oiksys_identities i JOIN oiksys_users u ON u.id = i.user_id
        WHERE i.issuer = $1 AND i.subject = $2 AND u.status = 'active' AND i.generation = $4
          AND i.last_seen IS NOT DISTINCT FROM $5::bigint
        FOR NO KEY UPDATE OF i ${row.last_seen === null ? "" : "SKIP LOCKED"}
      )
      UPDATE oiksys_identities i SET last_seen = $3, first_seen = CASE WHEN i.last_seen IS NULL THEN $3 ELSE i.first_seen END
      FROM due WHERE i.issuer = due.issuer AND i.subject = due.subject RETURNING i.generation`,
      [issuer, subject, at, row.generation, row.last_seen]);
      if (!marked) {
        const [current] = await read();
        if (current?.generation !== row.generation) return null;
        row = current;
      }
    }
    return { id: row.id, plane_user_id: row.plane_user_id, generation: row.generation };
  }

  // The address of the link (oiksys.directorio.v1): on each own sign-in, the `email` claim only if the identity
  // provider gives it verified; if it does not arrive, is not verified or does not have the shape of an address, it is
  // deleted (the earlier one is not kept). Only the link (issuer, subject) of that sign-in writes it, and each change
  // goes to the audit without the address: the actor is the person. Returns true if something changed. `resolved` is
  // what resolve() gave this sign-in: {id, generation}. If meanwhile the link was withdrawn or created again (for
  // another person or the same one) or the person was removed, nothing is written and it fails with `identity_changed`:
  // the claims of a sign-in never go to another link.
  async recordEmail(issuer, subject, { email, email_verified } = {}, resolved) {
    validKey(issuer, subject);
    check(resolved && typeof resolved.id === "string" && typeof resolved.generation === "string", "identity_changed");
    const shaped = shapedEmail(email);
    const value = shaped && email_verified === true ? email.toLowerCase() : null;
    const reason = value ? null : typeof email !== "string" || !email ? "missing" : !shaped ? "invalid" : "unverified";
    return this.tx(async q => {
      const [row] = await q.query(`SELECT i.user_id, i.email, i.generation, u.status FROM oiksys_identities i
        JOIN oiksys_users u ON u.id = i.user_id WHERE i.issuer = $1 AND i.subject = $2 FOR UPDATE OF i`, [issuer, subject]);
      check(row && row.user_id === resolved.id && row.generation === resolved.generation && row.status === "active", "identity_changed");
      if (row.email === value) return false;
      await q.run("UPDATE oiksys_identities SET email = $3, email_verified_at = $4 WHERE issuer = $1 AND subject = $2",
        [issuer, subject, value, value ? this.now() : null]);
      await this.audit(q, row.user_id, value ? "email_set" : "email_cleared_" + reason, row.user_id, issuer, subject);
      return true;
    });
  }

  // A person who already exists in Plane: their user.id IS the Plane UUID, and they are linked to it.
  async linkPlaneUser(issuer, subject, planeUserId, actor) {
    validKey(issuer, subject); validActor(actor);
    check(typeof planeUserId === "string" && UUID.test(planeUserId), "invalid_user");
    return this.tx(async q => {
      const [user] = await q.query("SELECT * FROM oiksys_users WHERE id = $1", [planeUserId]);
      check(!user || user.plane_user_id === planeUserId, "user_conflict");
      check(!(await q.query("SELECT 1 FROM oiksys_users WHERE plane_user_id = $1 AND id <> $1", [planeUserId])).length, "plane_user_taken");
      if (!user) {
        await q.run("INSERT INTO oiksys_users VALUES ($1, $1, 'active', $2)", [planeUserId, this.now()]);
        await this.audit(q, actor, "user_created_from_plane", planeUserId, null, null, planeUserId);
      }
      return this.bind(q, issuer, subject, planeUserId, actor);
    });
  }

  // Offline installation only. No sign-in or HTTP order can claim an empty directory.
  async firstOwner(issuer, subject, id) {
    validKey(issuer, subject);
    validActor(id);
    return this.tx(async tx => {
      const existing = await tx.query(`SELECT 1 FROM oiksys_users UNION ALL SELECT 1 FROM identities
        UNION ALL SELECT 1 FROM local_membership UNION ALL SELECT 1 FROM role_assignments LIMIT 1`);
      check(!existing.length, "directory_not_empty");
      const at = this.now();
      await tx.run("INSERT INTO oiksys_users VALUES ($1, NULL, 'active', $2)", [id, at]);
      await this.audit(tx, id, "user_created", id);
      await this.bind(tx, issuer, subject, id, id);
      await tx.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
      await tx.run(`INSERT INTO local_membership_audit (actor_id,user_id,previous_type,new_type,changed_at)
        VALUES ($1,$1,NULL,'team',$2)`, [id, at]);
    });
  }

  // A person with no Plane account: a new OikSys UUID. They can be linked to Plane later.
  async createUser(issuer, subject, actor) {
    validKey(issuer, subject); validActor(actor);
    return this.tx(async q => {
      check(!(await q.query("SELECT 1 FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject])).length, "identity_taken");
      const id = randomUUID();
      await q.run("INSERT INTO oiksys_users VALUES ($1, NULL, 'active', $2)", [id, this.now()]);
      await this.audit(q, actor, "user_created", id);
      return this.bind(q, issuer, subject, id, actor);
    });
  }

  async bind(q, issuer, subject, userId, actor) {
    const [current] = await q.query("SELECT user_id FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject]);
    if (current) { check(current.user_id === userId, "identity_taken"); return { id: userId, created: false }; }
    check(!(await q.query("SELECT 1 FROM oiksys_identities WHERE issuer = $1 AND user_id = $2", [issuer, userId])).length, "user_has_identity");
    await q.run("INSERT INTO oiksys_identities VALUES ($1, $2, $3, $4, NULL)", [issuer, subject, userId, this.now()]);
    await this.audit(q, actor, "identity_linked", userId, issuer, subject);
    return { id: userId, created: true };
  }

  async linkPlane(userId, planeUserId, actor) {
    validActor(actor);
    check([userId, planeUserId].every(v => typeof v === "string" && UUID.test(v)), "invalid_user");
    return this.tx(async q => {
      const [user] = await q.query("SELECT * FROM oiksys_users WHERE id = $1", [userId]);
      check(user, "not_found");
      if (user.plane_user_id === planeUserId) return false;
      check(user.plane_user_id === null, "user_conflict");
      // Also when it is who somebody else is here: what is of a person goes by both identifiers, and whoever leaves takes it away (views.mjs).
      check(!(await q.query("SELECT 1 FROM oiksys_users WHERE plane_user_id = $1 OR (id = $1 AND id <> $2)", [planeUserId, userId])).length, "plane_user_taken");
      await q.run("UPDATE oiksys_users SET plane_user_id = $1 WHERE id = $2", [planeUserId, userId]);
      await this.audit(q, actor, "plane_linked", userId, null, null, planeUserId);
      return true;
    });
  }

  // `expected` ({user_id, generation}, optional): it is only withdrawn if the link still belongs to that person and
  // that generation, in the same statement and under the map's lock. If between the read and the order it was withdrawn
  // and linked to another person (or created again), nothing is touched and it returns false.
  async unlink(issuer, subject, actor, { user_id = null, generation = null } = {}) {
    validKey(issuer, subject); validActor(actor);
    check([user_id, generation].every(v => v === null || (typeof v === "string" && UUID.test(v))), "invalid_request");
    return this.tx(async q => {
      const [row] = await q.query(`DELETE FROM oiksys_identities WHERE issuer = $1 AND subject = $2
        AND ($3::text IS NULL OR user_id::text = $3) AND ($4::text IS NULL OR generation::text = $4) RETURNING user_id`, [issuer, subject, user_id, generation]);
      if (!row) return false;
      await this.audit(q, actor, "identity_unlinked", row.user_id, issuer, subject);
      // The adoption goes with that generation of the link: withdrawing it closes it, and one created again later is no
      // longer its own.
      await q.run("UPDATE oiksys_adoptions SET undone_at = $3, undone_by = $4 WHERE issuer = $1 AND subject = $2 AND undone_at IS NULL",
        [issuer, subject, this.now(), actor]);
      return true;
    });
  }

  // Adoption: a new person with id = Plane UUID and their login, recorded under the run of the kit in the
  // same transaction. Repeating with the same run returns `adopted: false` (a lost answer). If the person, the UUID or
  // the login already existed in another way, `preexisting`: they are not taken over.
  async adopt(issuer, subject, planeUserId, run, actor) {
    validKey(issuer, subject); validActor(actor);
    check(typeof planeUserId === "string" && UUID.test(planeUserId), "invalid_user");
    check(typeof run === "string" && RUN.test(run), "invalid_request");
    return this.tx(async q => {
      const [mine] = await q.query("SELECT * FROM oiksys_adoptions WHERE user_id = $1", [planeUserId]);
      if (mine) {
        const [link] = await q.query("SELECT user_id, generation FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject]);
        const [user] = await q.query("SELECT status FROM oiksys_users WHERE id = $1", [planeUserId]);
        check(mine.ejecucion === run && mine.issuer === issuer && mine.subject === subject && mine.undone_at === null
          && link?.user_id === planeUserId && link.generation === mine.link_generation && user?.status === "active", "preexisting");
        return { id: planeUserId, adopted: false };
      }
      check(!(await q.query("SELECT 1 FROM oiksys_users WHERE id = $1 OR plane_user_id = $1", [planeUserId])).length, "preexisting");
      check(!(await q.query("SELECT 1 FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject])).length, "preexisting");
      await q.run("INSERT INTO oiksys_users VALUES ($1, $1, 'active', $2)", [planeUserId, this.now()]);
      await this.audit(q, actor, "user_adopted", planeUserId, null, null, planeUserId);
      await this.bind(q, issuer, subject, planeUserId, actor);
      const [{ generation }] = await q.query("SELECT generation FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject]);
      await q.run(`INSERT INTO oiksys_adoptions (user_id, ejecucion, issuer, subject, at, actor, link_generation)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`, [planeUserId, run, issuer, subject, this.now(), actor, generation]);
      return { id: planeUserId, adopted: true };
    });
  }

  // Undoing an adoption: it withdraws the login and deactivates the person in one transaction, only if that same run
  // created them with that login, the link is the same generation (the database sets it, also if another BFF creates it
  // again), the person is still active and has no other login. Otherwise `not_adopted`, and nothing is touched.
  async undoAdoption(issuer, subject, planeUserId, run, actor) {
    validKey(issuer, subject); validActor(actor);
    check(typeof planeUserId === "string" && UUID.test(planeUserId) && typeof run === "string" && RUN.test(run), "invalid_request");
    return this.tx(async q => {
      const [mine] = await q.query("SELECT * FROM oiksys_adoptions WHERE user_id = $1", [planeUserId]);
      const [link] = await q.query("SELECT user_id, generation FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject]);
      const [user] = await q.query("SELECT status FROM oiksys_users WHERE id = $1", [planeUserId]);
      const logins = await q.query("SELECT 1 FROM oiksys_identities WHERE user_id = $1", [planeUserId]);
      check(mine?.ejecucion === run && mine.issuer === issuer && mine.subject === subject && mine.undone_at === null
        && link?.user_id === planeUserId && link.generation === mine.link_generation && user?.status === "active"
        && logins.length === 1, "not_adopted");
      await q.run("DELETE FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [issuer, subject]);
      await this.audit(q, actor, "identity_unlinked", planeUserId, issuer, subject);
      await forgetPerson(q, [planeUserId]);
      await q.run("UPDATE oiksys_users SET status = 'disabled' WHERE id = $1", [planeUserId]);
      await this.audit(q, actor, "user_disabled", planeUserId);
      await q.run("UPDATE oiksys_adoptions SET undone_at = $2, undone_by = $3 WHERE user_id = $1", [planeUserId, this.now(), actor]);
      return true;
    });
  }

  async setStatus(userId, status, actor, programs = null) {
    validActor(actor);
    check(typeof userId === "string" && UUID.test(userId), "invalid_user");
    check(["active", "disabled"].includes(status), "invalid_status");
    return this.tx(async q => {
      const [user] = status === "disabled" ? await q.query("SELECT plane_user_id, agents_generation FROM oiksys_users WHERE id=$1 FOR UPDATE", [userId]) : [];
      const changed = await q.run("UPDATE oiksys_users SET status = $1 WHERE id = $2 AND status <> $1", [status, userId]);
      if (changed && status === "disabled") await forgetPerson(q, [userId, user?.plane_user_id]);
      if (changed) await this.audit(q, actor, "user_" + status, userId, null, null, null, null,
        user && programs ? JSON.stringify({ generation: user.agents_generation, programs }) : null);
      return changed === 1;
    });
  }

  // Reading for the administrator: people, their links and their Plane. `userId` filters one person.
  async list(userId) {
    return this.db.query(`SELECT u.id, u.plane_user_id, u.status, i.issuer, i.subject, i.generation, i.last_seen FROM oiksys_users u
      LEFT JOIN oiksys_identities i ON i.user_id = u.id ${userId ? "WHERE u.id = $1" : ""} ORDER BY u.id, i.issuer`, userId ? [userId] : []);
  }

  // Administration orders. Whoever calls sets `actor` from a verified session, never the data. `authorized(tx)`
  // checks the actor again inside the transaction that writes, with bff.ajustes (the lock of the revocations of role
  // and of the settings) and that of the map taken: a pending write does not survive losing the administration,
  // the deactivation of the person or the withdrawal of their link. Order: bff.ajustes and then the map.
  async administer(order, data, actor, authorized, { before = async () => {}, after = async () => {}, programs } = {}) {
    check(data && typeof data === "object" && !Array.isArray(data), "invalid_request");
    const { issuer, subject, plane_user_id, user_id, ejecucion } = data;
    const orders = map => ({
      enlazar: () => map.linkPlaneUser(issuer, subject, plane_user_id, actor),
      crear: () => map.createUser(issuer, subject, actor),
      "enlazar-plane": () => map.linkPlane(user_id, plane_user_id, actor),
      retirar: () => map.unlink(issuer, subject, actor, { user_id: user_id ?? null, generation: data.generation ?? null }),
      desactivar: () => map.setStatus(user_id, "disabled", actor, programs),
      activar: () => map.setStatus(user_id, "active", actor),
      adoptar: () => map.adopt(issuer, subject, plane_user_id, ejecucion, actor),
      "deshacer-adopcion": () => map.undoAdoption(issuer, subject, plane_user_id, ejecucion, actor)
    });
    check(typeof order === "string" && Object.hasOwn(orders(this), order), "invalid_request");
    check(typeof authorized === "function", "forbidden");
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      check(await authorized(tx) === true, "forbidden");
      // Check the actual target under the write lock. In a withdrawal, user_id and
      // generation are optional preconditions, never evidence of who owns the link.
      let targets = [];
      if (["desactivar", "retirar", "deshacer-adopcion"].includes(order)) {
        let target = order === "desactivar" ? user_id : plane_user_id;
        if (order === "retirar") {
          validKey(issuer, subject);
          const [link] = await tx.query("SELECT user_id FROM oiksys_identities WHERE issuer=$1 AND subject=$2 FOR UPDATE", [issuer, subject]);
          target = link?.user_id;
        }
        check(target !== actor && !this.owners.has(target), "forbidden");
        targets = [target];
      }
      if (order === "activar") targets = [user_id];
      // Older accounts can have a separate Plane ID. Changing their status also ends that ID's sessions.
      if (["activar", "desactivar"].includes(order) && !this.owners.has(actor) && typeof user_id === "string") {
        const [user] = await tx.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [user_id]);
        if (user?.plane_user_id) targets.push(user.plane_user_id);
      }
      // Which account is an owner's is decided by an owner or from the server, never by another administrator: whoever
      // signs in with it is the owner. In these orders either ID can be that of an owner.
      if (["enlazar", "enlazar-plane", "adoptar"].includes(order)) {
        targets = [user_id, plane_user_id];
        if (!this.owners.has(actor)) check(!targets.some(id => this.owners.has(id)), "forbidden");
      }
      // A damaged installation may have lost the original link. Only host recovery
      // can reclaim the account recorded by firstOwner, even while the portal is up.
      if (order === "crear" && this.owners.size) {
        validKey(issuer, subject);
        const reserved = await tx.query(`SELECT 1 FROM oiksys_identity_audit
          WHERE action='identity_linked' AND actor=user_id AND issuer=$1 AND subject=$2
          AND user_id=ANY($3::text[]) LIMIT 1`, [issuer, subject, [...this.owners]]);
        check(!reserved.length, "forbidden");
      }
      // Over the same transaction: the tx() of each order reuses it instead of opening another.
      await before(tx, order, data, targets.filter(id => typeof id === "string" && UUID.test(id)));
      const result = await orders(new IdentityMap({ db: tx, now: this.now }))[order]();
      await after(tx, order, data, result);
      return result;
    });
  }
}
