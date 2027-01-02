import { forgetPerson } from "./views.mjs";
import { SERVICES } from "./installation.mjs";
import { CLIENT_ID } from "./clients.mjs";
import { scope } from "./permissions.mjs";
import { officeChanges } from "../public/_frame/v1/admin-model.js";
import { COMPANY as OFFICE } from "../public/_frame/v1/es-known-topics.js";
import { randomUUID } from "node:crypto";
import { UUID } from "./roles.mjs";
import { IdentityMap } from "./auth-oidc/identity-map.mjs";
import { GatewayError } from "./auth-oidc/accounts-gateway.mjs";

export const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/;
const MAX_ATTEMPTS = 5;
export class InvitationError extends Error {
  constructor(status, code, field) { super(code); this.status = status; this.code = code; this.field = field; }
}
const check = (ok, status, code, field) => { if (!ok) throw new InvitationError(status, code, field); };
const expiry = result => Number.isSafeInteger(result.expires_at) && result.expires_at > 0 ? result.expires_at : null;

export class Invitations {
  constructor({ db, gateway, roles, issuer, agents = false, now = Date.now }) {
    this.db = db; this.gateway = gateway; this.agents = agents; this.roles = roles; this.issuer = issuer; this.now = now;
  }
  async list() {
    const rows = await this.db.query(`SELECT v.id, v.user_id, v.name, v.email, v.role,
      CASE WHEN v.state IN ('sent','resend_pending','cancel_pending','rejected') AND i.last_seen IS NOT NULL
        THEN 'completed' ELSE v.state END AS state,
      (v.state='rejected' AND v.attempts >= $2 AND u.status='active'
        AND v.failure_reason IS DISTINCT FROM 'rejected' AND i.last_seen IS NULL) AS retryable,
      v.created, v.updated, delivery.sent_at, v.expires_at, v.failure_reason, v.plane_requested,
      EXISTS (SELECT 1 FROM invitation_audit a WHERE a.invitation_id=v.id AND a.action='enrollment_factor_optional_by_role') AS enrollment_factor_optional_by_role
      FROM invitations v LEFT JOIN oiksys_identities i ON i.issuer=$1 AND i.subject=v.subject AND i.user_id=v.user_id
      LEFT JOIN oiksys_users u ON u.id=v.user_id
      LEFT JOIN (SELECT DISTINCT ON (invitation_id) invitation_id, at AS sent_at FROM invitation_audit
        WHERE action IN ('sent','resent') ORDER BY invitation_id, id DESC) delivery ON delivery.invitation_id=v.id
      ORDER BY v.created DESC, v.id`, [this.issuer, MAX_ATTEMPTS]);
    return rows.map(({ sent_at, expires_at, failure_reason, plane_requested, enrollment_factor_optional_by_role, ...row }) => ({
      ...row,
      ...(sent_at !== null ? { sent_at } : {}),
      ...(row.state === "sent" && expires_at !== null ? { expires_at } : {}),
      ...(row.state === "rejected" && failure_reason !== null ? { reason: failure_reason } : {}),
      ...(plane_requested ? { plane: { state: "pending" } } : {}),
      ...(enrollment_factor_optional_by_role ? { enrollment_factor_optional_by_role: true } : {})
    }));
  }
  async audit(tx, actor, id, action) {
    await tx.run("INSERT INTO invitation_audit (at, actor, invitation_id, action) VALUES ($1,$2,$3,$4)", [this.now(), actor, id, action]);
  }
  async checkManager(tx, actor, row) {
    // The role on the invitation can differ from today's assignment. Its login
    // may also have been linked to another person since the first delivery.
    const [link] = row.subject ? await tx.query(
      "SELECT user_id FROM oiksys_identities WHERE issuer=$1 AND subject=$2", [this.issuer, row.subject]) : [];
    check(!this.roles.owners.has(row.user_id) && await this.roles.mayManage(tx, actor.id, {
      people: link ? [row.user_id, link.user_id] : [row.user_id], roles: [row.role]
    }), 403, "forbidden");
  }
  async suspensionTarget(tx, userId, actor, { activating = false } = {}) {
    // After retirar + crear the account has a new portal ID. Resolve the
    // gateway's original invitation from the stored link in this issuer.
    const [row] = await tx.query(`SELECT v.*, u.status AS person_status, i.subject AS linked_subject, current_link.user_id AS linked_user FROM oiksys_users u
      LEFT JOIN oiksys_identities i ON i.user_id=u.id AND i.issuer=$2
      JOIN invitations v ON v.user_id=u.id OR v.subject=i.subject
      LEFT JOIN oiksys_identities current_link ON current_link.issuer=$2 AND current_link.subject=v.subject
      WHERE u.id=$1 ORDER BY (v.user_id=u.id) DESC LIMIT 1 FOR UPDATE OF u, v`, [userId, this.issuer]);
    // Disabling an old portal ID also suspends the account of the person using that login today.
    if (row && (row.linked_user !== userId || row.user_id !== userId))
      check(await this.roles.mayManage(tx, actor, { people: [row.user_id, row.linked_user].filter(Boolean) }), 403, "forbidden");
    // Reactivation must confirm suspension with IAM, even for an invitee who
    // became an owner while disabled. Never suspend a different owner's account.
    if (row && this.roles.owners.has(row.user_id)) {
      check(activating && row.person_status === "disabled" && row.user_id === userId
        && row.subject && row.subject === row.linked_subject, 403, "forbidden");
    }
    return row;
  }
  // Somebody who came in a list is there, with their role, and nobody has written to them: the accounts service has never heard
  // of this request. So it is ended here, without asking it, and it is sent only when somebody asks for it.
  async unprepare(tx, row, actor) {
    const [user] = await tx.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [row.user_id]);
    await forgetPerson(tx, [row.user_id, user?.plane_user_id]);
    await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [row.user_id]);
    await tx.run("UPDATE invitations SET state='cancelled', updated=$2, actor=$3 WHERE id=$1", [row.id, this.now(), actor]);
    await this.audit(tx, actor, row.id, "cancelled");
  }
  async release(tx, actor, id) {
    await tx.run("UPDATE invitations SET state='pending', next_attempt=$2, updated=$2, actor=$3 WHERE id=$1 AND state='prepared'", [id, this.now(), actor.id]);
    await this.audit(tx, actor.id, id, "created");
  }
  // Keep the local disable independent of IAM. Discard any queued resend.
  // Without a confirmed subject, cancel by request ID even if delivery timed out.
  async suspend(tx, userId, actor) {
    await tx.run("DELETE FROM pending_recoveries WHERE user_id=$1", [userId]);
    const row = await this.suspensionTarget(tx, userId, actor);
    if (!row || row.state === "cancelled") return;
    if (row.state === "prepared") { await this.unprepare(tx, row, actor); return; }
    if (!row.subject) {
      await tx.run(`UPDATE invitations SET state='cancel_pending', actor=$2, attempts=0,
        updated=$3, next_attempt=$3 WHERE id=$1`, [row.id, actor, this.now()]);
      await this.audit(tx, actor, row.id, "cancel_requested");
    } else {
      await tx.run(`UPDATE invitations SET suspension_pending=true, updated=$2, next_attempt=$2,
        state=CASE WHEN state='resend_pending' THEN 'sent' ELSE state END WHERE id=$1`, [row.id, this.now()]);
    }
    return row.id;
  }
  async finishSuspension(tx, row) {
    const result = await this.gateway.send("suspend", { solicitud: row.id });
    if (result?.ok !== true) throw new GatewayError(503, "iam_invalid_response");
    await tx.run("UPDATE invitations SET suspension_pending=false, expires_at=NULL WHERE id=$1", [row.id]);
  }
  async beforeActivation(tx, userId, actor) {
    const row = await this.suspensionTarget(tx, userId, actor, { activating: true });
    if (row?.person_status !== "disabled") return;
    if (!row.subject || row.state === "cancelled" || row.state === "cancel_pending")
      throw new InvitationError(409, "invalid_state");
    // Include people disabled by a previous release, before there was a queue.
    await this.finishSuspension(tx, row);
  }
  async recordEnrollmentPolicy(tx, { id, actor, user_id }) {
    const role = await this.roles.effective({ id: user_id, is_guest: false }, tx);
    const required = this.roles.mfa
      ? await this.roles.mfa.required(tx, user_id, role.role, await this.roles.settings.values(tx))
      : role.can_manage_roles;
    if (!required) {
      await tx.run(`INSERT INTO invitation_audit (at,actor,invitation_id,action)
        SELECT $1,$2,$3,'enrollment_factor_optional_by_role' WHERE NOT EXISTS (
          SELECT 1 FROM invitation_audit WHERE invitation_id=$3 AND action='enrollment_factor_optional_by_role')`,
        [this.now(), actor, id]);
    }
    return required;
  }
  /** Check both choices against the same snapshot, before either changes the permission version. */
  async choices(tx, actor, user, role, office, agent) {
    const permissions = this.roles.permissions;
    check(await this.roles.mayManage(tx, actor, { people: [user] }), 403, "forbidden");
    const version = await permissions.version(tx);
    check((!office || office.version === version) && (!agent || agent.version === version), 409, "version_conflict");
    const { tree, invalid } = await permissions.templateRows(tx, role), template = tree[role];
    const changes = office ? await this.office(tx, actor, user, template, invalid, office) : [];
    if (agent) {
      check(template?.mcp?.leer === "*" && !invalid.some(one => one.app === "mcp" && ["leer", "editar"].includes(one.action)), 409, "version_conflict");
      if (template.mcp.editar !== "*") changes.push({ kind: "persona", subject: user, app: "mcp", action: "editar", clients: "*" });
    }
    if (changes.length) await permissions.write(tx, actor, changes, {}, {}, []);
  }
  /** A personal list replaces the role's list, so keep its other entries and write only the exceptions needed. */
  async office(tx, actor, user, template, invalid, { id, read, revision }) {
    const permissions = this.roles.permissions;
    const [listed, known] = await permissions.reaches(actor, [["clientes", "leer"], ["context", "leer"]], tx);
    check(listed.has(id) && known.has(id), 403, "forbidden");
    const active = await tx.query("SELECT id, name FROM oiksys_clients WHERE state='active'"), offices = active.filter(one => one.name === OFFICE);
    const [registry] = await tx.query("SELECT revision FROM oiksys_client_registry");
    check(offices.length === 1 && offices[0].id === id && revision === Number(registry.revision), 409, "version_conflict");
    check(!invalid.some(one => ["clientes", "context"].includes(one.app) && one.action === "leer"), 409, "version_conflict");
    const projects = await tx.query("SELECT project_id FROM oiksys_plane_owners WHERE client_id=$1", [id]);
    return officeChanges(template, { id, read }, active, new Map(projects.map(row => [row.project_id, id]))).map(change => {
      const { app } = change, clients = scope(app, change.clients);
      check(clients, 400, "invalid_invitation", "office");
      return { kind: "persona", subject: user, app, action: "leer", clients };
    });
  }
  /** `later`: only the person, prepared. Their first mail is asked for apart (`release`). */
  async create(actor, body, authorized, { later = false } = {}) {
    const { nombre, correo, role } = body ?? {};
    check(typeof nombre === "string" && nombre.trim().length > 0 && nombre.trim().length <= 150
      && !/[\x00-\x1f]/.test(nombre), 400, "invalid_invitation", "nombre");
    check(typeof correo === "string" && correo.length <= 254 && EMAIL.test(correo), 400, "invalid_invitation", "correo");
    const guest = role === "client";
    check(this.roles.matrix.roles.some(r => r.id === role) && (!guest || !SERVICES.plane), 400, "invalid_invitation", "role");
    const { office, agent } = body;
    if (Object.hasOwn(body, "agent")) check(this.agents && !guest && !later && agent?.prepare === true
      && Number.isSafeInteger(agent.version) && Object.keys(agent).length === 2, 400, "invalid_invitation", "agent");
    if (Object.hasOwn(body, "office")) check(!guest && !later && typeof office?.id === "string" && CLIENT_ID.test(office.id)
      && typeof office.read === "boolean" && Number.isSafeInteger(office.version) && Number.isSafeInteger(office.revision)
      && Object.keys(office).length === 4, 400, "invalid_invitation", "office");
    const planeRequested = Object.hasOwn(body, "plane");
    check(!planeRequested || SERVICES.plane, 409, "plane_unavailable");
    // Only Equipo can read the actor's eligible candidates. Keep UUID assignment closed until the BFF can verify it.
    check(!planeRequested || (body.plane && typeof body.plane === "object" && !Array.isArray(body.plane)
      && Object.keys(body.plane).length === 0), 409, "plane_unavailable");
    const id = randomUUID(), userId = randomUUID(), now = this.now();
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      check(await authorized(tx), 403, "forbidden");
      check(await this.roles.mayManage(tx, actor.id, { roles: [role] }), 403, "forbidden");
      check(!(await tx.query(`SELECT 1 FROM invitations v JOIN oiksys_users u ON u.id=v.user_id
        WHERE lower(v.email)=lower($1) AND v.state<>'cancelled' AND (v.state<>'rejected' OR u.status='active')
        UNION ALL SELECT 1 FROM oiksys_identities WHERE lower(email)=lower($1) LIMIT 1`, [correo])).length, 409, "email_taken");
      await tx.run("INSERT INTO oiksys_users (id, plane_user_id, status, created) VALUES ($1,NULL,'active',$2)", [userId, now]);
      await tx.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,$3)", [userId, nombre.trim(), guest]);
      // Local guest access starts in this transaction, before the invitation can be delivered.
      if (!SERVICES.plane) check(await this.roles.membership?.current(tx) === "1", 503, "membership_unavailable");
      if (!SERVICES.plane || (await tx.query("SELECT 1 FROM local_membership_seed UNION ALL SELECT 1 FROM local_membership_mode WHERE mode='1'")).length) {
        const type = guest ? "client" : "team";
        await tx.run("INSERT INTO local_membership (user_id,member_type) VALUES ($1,$2)", [userId, type]);
        await tx.run("INSERT INTO local_membership_audit (actor_id,user_id,new_type,changed_at) VALUES ($1,$2,$3,$4)",
          [actor.id, userId, type, now]);
      }
      if (!guest) {
        await tx.run("INSERT INTO role_assignments (user_id,role,confirmed_by,updated_at) VALUES ($1,$2,$3,$4)", [userId, role, actor.id, now]);
        await tx.run("INSERT INTO role_audit (actor_id,target_id,previous_role,new_role,confirmed_at) VALUES ($1,$2,NULL,$3,$4)", [actor.id, userId, role, now]);
        if (office || agent) await this.choices(tx, actor.id, userId, role, office, agent);
      }
      await tx.run(`INSERT INTO invitations (id,user_id,name,email,role,actor,state,operation_id,next_attempt,created,updated,plane_requested)
        VALUES ($1,$2,$3,$4,$5,$6,$9,$1,$7,$7,$7,$8)`, [id, userId, nombre.trim(), correo, role, actor.id, now, planeRequested, later ? "prepared" : "pending"]);
      await this.audit(tx, actor.id, id, later ? "prepared" : "created");
      if (!later) await this.recordEnrollmentPolicy(tx, { id, actor: actor.id, user_id: userId });
    });
    if (!later) await this.process(id, { due: true });
    return { id, user_id: userId };
  }
  async cancel(actor, id, authorized) {
    check(typeof id === "string" && UUID.test(id), 400, "invalid_invitation");
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      check(await authorized(tx), 403, "forbidden");
      const [row] = await tx.query("SELECT * FROM invitations WHERE id=$1 FOR UPDATE", [id]);
      check(row && ["prepared", "pending", "sent", "resend_pending", "cancel_pending", "rejected"].includes(row.state), 409, "invalid_state");
      await this.checkManager(tx, actor, row);
      check(row.user_id !== actor.id, 403, "forbidden");
      if (row.state === "cancel_pending") return;
      if (row.state === "prepared") return this.unprepare(tx, row, actor.id);
      await tx.run("UPDATE invitations SET state='cancel_pending', attempts=0, next_attempt=$2, updated=$2, actor=$3 WHERE id=$1", [id, this.now(), actor.id]);
      await this.audit(tx, actor.id, id, "cancel_requested");
    });
    await this.process(id, { due: true });
  }
  async resend(actor, id, authorized) {
    check(typeof id === "string" && UUID.test(id), 400, "invalid_invitation");
    const [observed] = await this.db.query("SELECT operation_id, state FROM invitations WHERE id=$1", [id]);
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      check(await authorized(tx), 403, "forbidden");
      const [row] = await tx.query("SELECT * FROM invitations WHERE id=$1 FOR UPDATE", [id]);
      check(row && (row.state === "prepared" || ["sent", "resend_pending"].includes(row.state) && row.subject), 409, "invalid_state");
      await this.checkManager(tx, actor, row);
      check(!row.suspension_pending && (await tx.query("SELECT 1 FROM oiksys_users WHERE id=$1 AND status='active'", [row.user_id])).length,
        409, "invalid_state");
      if (row.state === "prepared") return this.release(tx, actor, id);
      // A concurrent resend may already have finished while this request waited for the lock.
      if (row.state === "resend_pending" || observed?.state !== "sent" || row.operation_id !== observed.operation_id) return;
      await tx.run("UPDATE invitations SET state='resend_pending', operation_id=$4, attempts=0, next_attempt=$2, updated=$2, actor=$3 WHERE id=$1", [id, this.now(), actor.id, randomUUID()]);
      await this.audit(tx, actor.id, id, "resend_requested");
    });
    await this.process(id, { due: true });
  }
  // «Reintentar»: an invitation that reached the limit of attempts returns to the operation that used it up (invite,
  // resend or cancel), with its same key and the counter at zero. The limit stays: five more failures take it back to
  // «Necesita atención». A refusal of IAM (the address is taken) is not retried: the person was left deactivated.
  async retry(actor, id, authorized) {
    check(typeof id === "string" && UUID.test(id), 400, "invalid_invitation");
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      check(await authorized(tx), 403, "forbidden");
      const [row] = await tx.query("SELECT * FROM invitations WHERE id=$1 FOR UPDATE", [id]);
      check(row && row.state === "rejected" && row.attempts >= MAX_ATTEMPTS && row.failure_reason !== "rejected", 409, "invalid_state");
      await this.checkManager(tx, actor, row);
      const [last] = await tx.query(`SELECT action FROM invitation_audit WHERE invitation_id=$1
        AND action IN ('created','resend_requested','cancel_requested') ORDER BY id DESC LIMIT 1`, [id]);
      const state = { created: "pending", resend_requested: "resend_pending", cancel_requested: "cancel_pending" }[last?.action];
      const [user] = await tx.query(`SELECT u.status,i.last_seen FROM oiksys_users u LEFT JOIN oiksys_identities i
        ON i.user_id=u.id AND i.issuer=$2 AND i.subject=$3 WHERE u.id=$1`, [row.user_id, this.issuer, row.subject]);
      check(state && user?.status === "active" && user.last_seen === null && (state === "pending" ? !row.subject : row.subject),
        409, "invalid_state");
      await tx.run("UPDATE invitations SET state=$2, attempts=0, next_attempt=$3, updated=$3, actor=$4 WHERE id=$1", [id, state, this.now(), actor.id]);
      await this.audit(tx, actor.id, id, "retry_requested");
    });
    await this.process(id, { due: true });
  }
  // Who the mail says that invites: whoever sent it last. Only for a gateway that takes it.
  async inviter(tx, actor) {
    if (!this.gateway.namesInviter) return {};
    const [person] = await tx.query("SELECT name FROM identities WHERE user_id=$1", [actor]);
    const name = [...(person?.name ?? "").replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, 150).join("").trim();
    return name ? { invita: name } : {};
  }
  async process(id, { due = false } = {}) {
    return this.db.tx(async tx => {
      // Serialize with role/settings changes, including the call: no older retry can re-add MFA exemption after promotion.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      const [row] = await tx.query("SELECT * FROM invitations WHERE id=$1 FOR UPDATE", [id]);
      if (!row || this.roles.owners.has(row.user_id)) return;
      if (due && row.next_attempt > this.now()) return;
      if (row.suspension_pending) {
        try { await this.finishSuspension(tx, row); }
        catch (error) {
          if (!(error instanceof GatewayError)) throw error;
          await tx.run("UPDATE invitations SET next_attempt=$2 WHERE id=$1", [row.id, this.now() + 30000]);
          return;
        }
      }
      if (!["pending", "resend_pending", "cancel_pending"].includes(row.state)) return;
      let result;
      try {
        if (row.state === "cancel_pending") result = await this.gateway.send("anular", { solicitud: row.id });
        else if (row.state === "resend_pending") result = await this.gateway.send("reenviar", { subject: row.subject, solicitud: row.operation_id, ...await this.inviter(tx, row.actor) });
        else {
          const required = await this.recordEnrollmentPolicy(tx, row);
          result = await this.gateway.send("invitar", { solicitud: row.id, correo: row.email, nombre: row.name, admin: required, ...await this.inviter(tx, row.actor) });
        }
        if (row.state === "pending" ? !(result && typeof result.subject === "string" && UUID.test(result.subject)) : result?.ok !== true)
          throw new GatewayError(503, "iam_invalid_response");
      } catch (error) {
        if (!(error instanceof GatewayError)) throw error;
        const rejected = error.code === "iam_rejected" || row.attempts + 1 >= MAX_ATTEMPTS;
        await tx.run("UPDATE invitations SET state=$2, attempts=attempts+1, next_attempt=$3, updated=$4, failure_reason=$5 WHERE id=$1",
          [id, rejected ? "rejected" : row.state, this.now() + Math.min(3600000, 30000 * 2 ** Math.min(row.attempts, 7)), this.now(),
            error.code === "iam_rejected" ? "rejected" : error.code === "iam_unavailable" ? "unavailable" : null]);
        if (error.code === "iam_rejected" && row.state === "pending") {
          const [user] = await tx.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [row.user_id]);
          await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [row.user_id]);
          await forgetPerson(tx, [row.user_id, user?.plane_user_id]);
        }
        await this.audit(tx, row.actor, id, rejected ? "rejected" : "retry_scheduled");
        return;
      }
      if (row.state === "cancel_pending") {
        const [user] = await tx.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [row.user_id]);
        await forgetPerson(tx, [row.user_id, user?.plane_user_id]);
        await tx.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [row.user_id]);
        await tx.run("UPDATE invitations SET state='cancelled', updated=$2 WHERE id=$1", [id, this.now()]);
        await this.audit(tx, row.actor, id, "cancelled");
        return;
      }
      if (row.state === "resend_pending") {
        await tx.run("UPDATE invitations SET state='sent', updated=$2, expires_at=$3, failure_reason=NULL WHERE id=$1", [id, this.now(), expiry(result)]);
        await this.audit(tx, row.actor, id, "resent");
        return;
      }
      const map = new IdentityMap({ db: tx, now: this.now });
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      await map.bind(tx, this.issuer, result.subject, row.user_id, row.actor);
      await tx.run("UPDATE invitations SET state='sent', subject=$2, updated=$3, expires_at=$4, failure_reason=NULL WHERE id=$1",
        [id, result.subject, this.now(), expiry(result)]);
      await this.audit(tx, row.actor, id, "sent");
    });
  }
  async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      const rows = await this.db.query("SELECT id FROM invitations WHERE (suspension_pending OR state IN ('pending','resend_pending','cancel_pending')) AND next_attempt <= $1 ORDER BY next_attempt LIMIT 10", [this.now()]);
      for (const row of rows) await this.process(row.id, { due: true });
    } finally { this.draining = false; }
  }
}
