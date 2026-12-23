import { forgetPerson } from "../views.mjs";
// Mapa de identidad de OikSys (#153): (issuer, sub) verificado → user.id estable, según oiksys.identity.v1.
// - Quien ya existe conserva como user.id el UUID de su usuario de Plane; el sub del IdP no lo sustituye.
// - Nunca se enlaza ni se busca por correo, y entrar no crea personas: el vínculo lo da un admin.
// - Un vínculo no se reasigna: para cambiarlo hay que retirarlo antes, y queda auditado.
// En la base bff del Postgres de OikSys (#164), con el mismo esquema e interfaz que tenía en SQLite.
import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RUN = /^[A-Za-z0-9._-]{1,64}$/;  // nombre de una ejecución del kit de adopción
const ISSUER = /^https:\/\/[a-z0-9.-]+(?::\d+)?\/[\x21-\x7e]*$/;
// Forma de dirección, no validación: la que acepta el cliente de Anuncios (`directorio_correo._email`), que invalida
// la lista entera si una sola no la cumple. ASCII imprimible, 254 como mucho, una sola @ con las dos partes y un
// punto en el dominio, sin los caracteres que una cabecera de correo trataría aparte. Lo demás va a sin_correo.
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
  constructor({ db, now = Date.now }) { this.db = db; this.now = now; }
  // Las escrituras del mapa se serializan entre instancias, como hacía BEGIN IMMEDIATE en SQLite.
  tx(fn) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      return fn(tx);
    });
  }
  // `issuance`: the non-secret reference of an emergency issuance (#1544), on its own rows only.
  async audit(q, actor, action, user_id, issuer = null, subject = null, plane_user_id = null, issuance = null) {
    await q.run(`INSERT INTO oiksys_identity_audit (at, actor, action, issuer, subject, user_id, plane_user_id, issuance)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [this.now(), actor, action, issuer, subject, user_id, plane_user_id, issuance]);
  }

  // Login: solo un vínculo existente de una persona activa. null = no hay sesión (sin crear nada). `generation` es
  // la del vínculo resuelto: lo que se escriba después por este login (el correo) va atado a ella.
  async resolve(issuer, subject) {
    validKey(issuer, subject);
    const [row] = await this.db.query(`UPDATE oiksys_identities i SET last_seen = $3 FROM oiksys_users u
      WHERE u.id = i.user_id AND i.issuer = $1 AND i.subject = $2 AND u.status = 'active' RETURNING u.id, u.plane_user_id, i.generation`, [issuer, subject, this.now()]);
    return row ? { id: row.id, plane_user_id: row.plane_user_id ?? null, generation: row.generation } : null;
  }

  // Correo del vínculo (oiksys.directorio.v1, #446): en cada login propio, el claim `email` solo si el IdP lo da
  // verificado; si no llega, no está verificado o no tiene forma de dirección, se borra (no se conserva el anterior).
  // Lo escribe solo el vínculo (issuer, subject) de ese login, y cada cambio va a la auditoría sin la dirección: el
  // actor es la propia persona. Devuelve true si cambió algo.
  // `resolved` es lo que dio resolve() a este login: {id, generation}. Si entre tanto el vínculo se retiró, se
  // recreó (para otra persona o para la misma) o la persona se dio de baja, no se escribe nada y falla con
  // `identity_changed`: los claims de un login no van nunca a otro vínculo (NO APTO de cxj en 2870c1e).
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

  // Persona que ya existe en Plane: su user.id ES el UUID de Plane, y queda enlazada a él.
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

  // Persona sin cuenta de Plane: UUID nuevo de OikSys. Se puede enlazar a Plane más adelante.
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
      check(!(await q.query("SELECT 1 FROM oiksys_users WHERE plane_user_id = $1", [planeUserId])).length, "plane_user_taken");
      await q.run("UPDATE oiksys_users SET plane_user_id = $1 WHERE id = $2", [planeUserId, userId]);
      await this.audit(q, actor, "plane_linked", userId, null, null, planeUserId);
      return true;
    });
  }

  // `expected` ({user_id, generation}, opcionales): solo se retira si el vínculo sigue siendo de esa persona y de
  // esa generación, en la misma sentencia y bajo el candado del mapa. Si entre la lectura y la orden se retiró y
  // se enlazó a otra persona (o se recreó), no se toca nada y devuelve false (NO APTO de cxj en #471).
  async unlink(issuer, subject, actor, { user_id = null, generation = null } = {}) {
    validKey(issuer, subject); validActor(actor);
    check([user_id, generation].every(v => v === null || (typeof v === "string" && UUID.test(v))), "invalid_request");
    return this.tx(async q => {
      const [row] = await q.query(`DELETE FROM oiksys_identities WHERE issuer = $1 AND subject = $2
        AND ($3::text IS NULL OR user_id::text = $3) AND ($4::text IS NULL OR generation::text = $4) RETURNING user_id`, [issuer, subject, user_id, generation]);
      if (!row) return false;
      await this.audit(q, actor, "identity_unlinked", row.user_id, issuer, subject);
      // La adopción va con esa generación del vínculo: retirarlo la cierra, y uno recreado después ya no es suyo.
      await q.run("UPDATE oiksys_adoptions SET undone_at = $3, undone_by = $4 WHERE issuer = $1 AND subject = $2 AND undone_at IS NULL",
        [issuer, subject, this.now(), actor]);
      return true;
    });
  }

  // Adopción de E2 (oiksys#131): persona nueva con id = UUID de Plane y su login, apuntados a la ejecución del kit
  // en la misma transacción. Repetir con la misma ejecución devuelve `adopted: false` (una respuesta perdida). Si
  // la persona, el UUID o el login ya existían por otra vía, `preexisting`: no se hacen suyos.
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

  // Vuelta atrás de una adopción: retira el login y desactiva a la persona en una transacción, solo si esa misma
  // ejecución la creó con ese login, el vínculo es la misma generación (la pone la base, también si otro BFF lo
  // recrea), la persona sigue activa y no tiene otro login.
  // Si no, `not_adopted` y no toca nada.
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

  async setStatus(userId, status, actor) {
    validActor(actor);
    check(["active", "disabled"].includes(status), "invalid_status");
    return this.tx(async q => {
      const [user] = status === "disabled" ? await q.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1 FOR UPDATE", [userId]) : [];
      const changed = await q.run("UPDATE oiksys_users SET status = $1 WHERE id = $2 AND status <> $1", [status, userId]);
      if (changed && status === "disabled") await forgetPerson(q, [userId, user?.plane_user_id]);
      if (changed) await this.audit(q, actor, "user_" + status, userId);
      return changed === 1;
    });
  }

  // Lectura para el admin: personas, sus vínculos y su Plane. `userId` filtra a una persona.
  async list(userId) {
    return this.db.query(`SELECT u.id, u.plane_user_id, u.status, i.issuer, i.subject, i.generation, i.last_seen FROM oiksys_users u
      LEFT JOIN oiksys_identities i ON i.user_id = u.id ${userId ? "WHERE u.id = $1" : ""} ORDER BY u.id, i.issuer`, userId ? [userId] : []);
  }

  // Órdenes de administración (#217). `actor` lo pone quien llama desde una sesión verificada, nunca los datos.
  // `authorized(tx)` vuelve a comprobar al actor dentro de la transacción que escribe, con bff.ajustes (el bloqueo
  // de las revocaciones de rol y de ajustes, #213) y el del mapa tomados: una escritura pendiente no sobrevive a
  // que le quiten la administración, desactiven a la persona o retiren su vínculo. Orden: bff.ajustes y el mapa.
  async administer(order, data, actor, authorized, { before = async () => {}, after = async () => {} } = {}) {
    check(data && typeof data === "object" && !Array.isArray(data), "invalid_request");
    const { issuer, subject, plane_user_id, user_id, ejecucion } = data;
    const orders = map => ({
      enlazar: () => map.linkPlaneUser(issuer, subject, plane_user_id, actor),
      crear: () => map.createUser(issuer, subject, actor),
      "enlazar-plane": () => map.linkPlane(user_id, plane_user_id, actor),
      retirar: () => map.unlink(issuer, subject, actor, { user_id: user_id ?? null, generation: data.generation ?? null }),
      desactivar: () => map.setStatus(user_id, "disabled", actor),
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
      // Sobre la misma transacción: los tx() de cada orden la reutilizan en vez de abrir otra.
      await before(tx, order, data);
      const result = await orders(new IdentityMap({ db: tx, now: this.now }))[order]();
      await after(tx, order, data, result);
      return result;
    });
  }
}
