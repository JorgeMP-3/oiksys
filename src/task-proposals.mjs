// A connected agent can leave one of its person's tasks for approval. Only the person's session
// can take it further. The gateway, operation, change and permissions are fixed here.
import { programState, requireProgram } from "./agent-programs.mjs";
import { createHash, randomUUID } from "node:crypto";
import { agentDoor, connected, ContextError, exactly, fail, invalid, iso, plain } from "./context.mjs";
import { UUID } from "./roles.mjs";
import P from "../public/_frame/v1/es-profile.js";
import { tidy } from "../public/_frame/v1/company-model.js";
import { sameLook } from "./same-look.mjs";

const PREPARE = "/internal/task-proposals/v1/finish";
const PREPARE_HANDOVER = "/internal/task-proposals/v1/handover";
const OWN = "/api/bff/v1/task-proposals";
const APP = "plane-tasks", MINE = "plane-tasks.mine@1", FINISH = "plane-tasks.finish@1";
const HOME = "/api/tareas/v1/inicio";
const HANDOVER = "plane-tasks.handover@1";
/** The changes of one task, by the name with which the record keeps them. */
export const PREPARED = [FINISH, HANDOVER];
const PASS = "/api/tareas/v1/pasar";
const DAY = 86_400_000;
// Counted together with the lists of changes (proposals.mjs): it is one person who has to read all of them.
export const LIMITS = { waiting: 5, day: 20, connectionWaiting: 3, connectionDay: 10 };
const HANDOVER_WINDOW = 10 * 60_000, HANDOVER_LIMIT = 5;
const hidden = () => fail(404, "not_found");
const words = text => text.normalize("NFKD").replace(/\p{M}/gu, "").trim().replace(/\s+/gu, " ").toLowerCase();
// An exact spelling selects a person. A looser comparison can only veto that choice.
// Keep even invalid directory entries in the collision check. A name the page would
// clean up must not make its visible twin appear unique.
const exactName = value => tidy(value).toLowerCase();
const letters = value => value.replace(/[^\p{L}]/gu, "");
const scripts = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u];
function usableName(value) {
  if (!/^[\p{L}\p{M} .’'-]+$/u.test(value) || /\p{Default_Ignorable_Code_Point}/u.test(value)) return false;
  const chars = [...letters(value)];
  return chars.length > 0 && !scripts.some(script => chars.some(c => script.test(c)) && !chars.every(c => script.test(c)));
}
// Common Cyrillic and Greek lookalikes of Latin letters are ambiguous even when the unsafe spelling is on the other person's record.
const nameKey = value => sameLook(tidy(value));
const finish = { id: FINISH, tipo: "accion", dueno: APP, permission: "terminar", method: "POST", path: HOME,
  purpose: P.agent.door.finishProposal };
const handover = { ...finish, id: HANDOVER, permission: "pasar", path: PASS, purpose: P.agent.door.handoverProposal };
// These two still have an order of their own in the connector.
const TOOLS = { [FINISH]: "prepare_task_finish", [HANDOVER]: "prepare_task_handover" };

// An installed declaration cannot introduce a write. This approval depends on the exact read installation.
export function proposalsFor(reads) {
  const read = reads.get(MINE);
  if (!read?.salida || read.dueno !== APP || read.path !== HOME) return [];
  return [finish, handover].map(action => ({ ...action, listed: { id: action.id, purpose: action.purpose, app: "Tareas", tool: TOOLS[action.id] },
    stamp: createHash("sha256").update(JSON.stringify([read.stamp, action])).digest("hex") }));
}

export function mayPropose(who, op, one) {
  if (op.tipo !== "accion") return true;
  const grant = who?.permisos[op.dueno]?.[op.permission];
  return one.areas.mcp === "write" && who?.permisos.mcp?.editar === "*" && (grant === "*" || Array.isArray(grant) && grant.length > 0);
}

const identity = row => ({ person_id: row.person_id, connection_id: row.connection_id, agents_generation: row.generation });
const writer = (active, given) => active.find(one => one.id === given.connection_id && one.ended_at === null
  && one.agents_generation === given.agents_generation && one.areas.mcp === "write");
const visible = (row, client, one) => ({ id: row.id, action: row.action, program: row.program,
  verified: one.verified && one.program === row.program, at: iso(row.made), client,
  item: row.item, revision: row.revision, title: row.title, state: row.state, result: row.result,
  ...(row.receiver_name ? { receiver: row.receiver_name } : {}) });

export class TaskProposals {
  #preparing = new Set();

  constructor(reads) {
    this.reads = reads;
    this.context = reads.context;
    const { db, now, permissions } = this.context;
    Object.assign(this, { db, now, permissions });
  }

  async connection(given) {
    this.reads.check({ given });
    const { cuts, client } = this.reads.agents;
    const active = await cuts.read(() => client.of(given.person_id));
    return { one: writer(active, given) ?? hidden(), active };
  }

  // Match a whole OikSys name. Never give the agent a directory or accept a target identifier
  // from it. Check the same named person when listing, approving and just before the write.
  async receiver(tx, person, client, project, name, row) {
    const people = await tx.query(`SELECT u.id, COALESCE(NULLIF(i.name, ''), p.name) AS name FROM oiksys_users u
      LEFT JOIN identities i ON i.user_id=u.id LEFT JOIN identities p ON p.user_id=u.plane_user_id WHERE u.status='active'`);
    if (!usableName(name)) hidden();
    const key = nameKey(name);
    const matches = people.filter(one => one.name && nameKey(one.name) === key);
    const [target] = matches;
    if (matches.length !== 1 || !usableName(target.name) || exactName(target.name) !== exactName(name)
        || target.id === person || row && (row.receiver_id !== target.id || row.receiver_name !== target.name)
        || (await this.permissions.person(target.id, tx))?.member_type !== "team"
        || !(await this.permissions.check(target.id, "clientes", "leer", client, tx)).permitido
        || (await this.permissions.clients(target.id, APP, "leer", tx, true)).proyectos?.[client] !== project) hidden();
    return { receiver_id: target.id, receiver_name: target.name };
  }

  // Check both grant ids, even after a withdrawal followed immediately by a new grant.
  async access(tx, given, item, row) {
    const action = row?.action ?? (given.to === undefined ? FINISH : HANDOVER);
    const op = proposalsFor(this.reads.reads).find(one => one.id === action);
    const who = await this.reads.holder(tx, given);
    if (!op || who?.permisos.mcp?.editar !== "*" || !who.role) hidden();
    const [grants] = await tx.query(`SELECT r.id AS read_grant, a.id AS action_grant FROM oiksys_app_read_grants r
      JOIN oiksys_app_read_grants a USING (person_id, connection_id, generation)
      WHERE r.person_id=$1 AND r.connection_id=$2 AND r.generation=$3 AND r.operation=$4 AND r.stamp=$5 AND a.operation=$6 AND a.stamp=$7`,
      [given.person_id, given.connection_id, given.agents_generation, MINE, this.reads.reads.get(MINE).stamp, op.id, op.stamp]);
    if (!grants || row && (grants.read_grant !== row.read_grant || grants.action_grant !== row.action_grant)) hidden();
    const [project] = item.split(".");
    const { proyectos } = await this.permissions.clients(given.person_id, APP, "leer", tx, true);
    const ids = Object.keys(proyectos).filter(id => proyectos[id] === project);
    const [id] = ids;
    if (ids.length !== 1 || row && row.client_id !== id
        || !(await this.permissions.check(given.person_id, "clientes", "leer", id, tx)).permitido
        || !(await this.permissions.check(given.person_id, APP, op.permission, id, tx)).permitido) hidden();
    const [client] = await tx.query("SELECT id, name FROM oiksys_clients WHERE id=$1 AND state='active'", [id]);
    const receiver = row && action === HANDOVER ? await this.receiver(tx, given.person_id, id, project, row.receiver_name, row) : {};
    this.reads.check({ given });
    return { ...grants, action, ...receiver, client_id: id, client: client ?? hidden() };
  }

  async record(tx, row, event) {
    await tx.run(`INSERT INTO oiksys_task_proposal_log
      (proposal_id, person_id, connection_id, program, action, client_id, item, revision, event, at, receiver_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [row.id, row.person_id, row.connection_id, row.program, row.action,
      row.client_id, row.item, row.revision, event, this.now(), row.receiver_id]);
  }

  // An interrupted approval becomes uncertain. Nothing moves it back into the queue.
  async clean(tx, person) {
    const now = this.now();
    const changed = await tx.query(`UPDATE oiksys_task_proposals p SET
      result=CASE WHEN result='approved' THEN 'unknown' ELSE 'expired' END, title=NULL, state=NULL, receiver_name=NULL
      WHERE ($1::text IS NULL OR person_id=$1) AND ((result='approved' AND decided<$2) OR (result='prepared' AND
        (made<$3 OR NOT EXISTS (SELECT 1 FROM oiksys_users u WHERE u.id=p.person_id AND u.agents_generation=p.generation)
          OR NOT EXISTS (SELECT 1 FROM oiksys_app_read_grants g WHERE g.id=p.read_grant)
          OR NOT EXISTS (SELECT 1 FROM oiksys_app_read_grants g WHERE g.id=p.action_grant)))) RETURNING *`,
      [person, now - 60_000, now - DAY]);
    for (const row of changed) await this.record(tx, row, row.result);
  }

  prune() {
    return this.db.tx(async tx => {
      await this.clean(tx, null);
      await tx.run("DELETE FROM oiksys_handover_attempts WHERE at <= $1", [this.now() - HANDOVER_WINDOW]);
    });
  }

  // The list and the waiting limit use the same live connection and access checks.
  async shown(tx, active, row) {
    const given = identity(row), one = writer(active, given);
    if (!one || row.result !== "prepared" || this.now() - row.made >= DAY) return null;
    try {
      const { client } = await this.access(tx, given, row.item, row);
      const proposal = visible(row, client, one);
      if (!(await programState(tx, APP)).enabled) proposal.disabled = true;
      return proposal;
    } catch (error) {
      if (error instanceof ContextError && error.status === 404) return null;
      throw error;
    }
  }

  /** Of the ones that wait, those that this person can see now, and how many there have been today. For the limits of the lists. */
  async waiting(tx, person, active) {
    const rows = await tx.query("SELECT * FROM oiksys_task_proposals WHERE person_id=$1 AND result='prepared'", [person]), seen = [];
    for (const row of rows) if (await this.shown(tx, active, row)) seen.push(row);
    return seen;
  }
  async today(tx, person) {
    const rows = await tx.query("SELECT connection_id, made FROM oiksys_task_proposals WHERE person_id=$1 AND made>$2", [person, this.now() - 26 * 3_600_000]);
    const today = this.context.day(this.now());
    return rows.filter(r => this.context.day(r.made) === today);
  }

  async withinLimit(tx, given, active, inserting = false) {
    const { person_id: person, connection_id: connection, item, revision } = given;
    const rows = await tx.query(`SELECT * FROM oiksys_task_proposals WHERE person_id=$1
      AND (made>$2 OR (item=$3 AND revision=$4 AND result IN ('done','unknown'))) ORDER BY made`, [person, this.now() - 26 * 3_600_000, item, revision]);
    if (rows.some(r => r.item === item && r.revision === revision && ["done", "unknown"].includes(r.result))) fail(409, "revision_used");
    if (rows.some(r => r.item === item && r.result === "approved")) fail(409, "already_proposed");
    const waiting = rows.filter(r => r.result === "prepared");
    const same = waiting.find(r => r.item === item), replace = new Set();
    if (same) {
      if (await this.shown(tx, active, same)) fail(409, "already_proposed");
      replace.add(same);
    }
    const mine = r => r.connection_id === connection, today = this.context.day(this.now());
    const daily = [...rows.filter(r => this.context.day(r.made) === today), ...await this.lists?.today(tx, person) ?? []];
    const lists = await this.lists?.waiting(tx, person, active) ?? [];
    if (daily.length >= LIMITS.day || daily.filter(mine).length >= LIMITS.connectionDay) fail(429, "proposal_limit");
    // Make room for this connection first. A hidden row of another agent may free the
    // task or a shared place, but cannot lift this agent's own cap.
    const room = async (group, maximum) => {
      const remaining = group.filter(r => !replace.has(r));
      let needed = remaining.length + 1 - maximum;
      if (needed <= 0) return;
      for (const row of remaining) {
        if (await this.shown(tx, active, row)) continue;
        replace.add(row);
        needed--;
        if (!needed) return;
      }
      fail(429, "proposal_limit");
    };
    await room(waiting.filter(mine), LIMITS.connectionWaiting - lists.filter(mine).length);
    await room(waiting, LIMITS.waiting - lists.length);
    // Expire only as part of a successful insertion. Restoring access cannot overfill either limit.
    if (inserting) for (const row of replace) {
      const [expired] = await tx.query(`UPDATE oiksys_task_proposals SET result='expired', title=NULL, state=NULL, receiver_name=NULL
        WHERE id=$1 AND result='prepared' RETURNING *`, [row.id]);
      if (!expired) fail(409, "already_proposed");
      await this.record(tx, expired, "expired");
    }
  }

  async prepare(given) {
    const { item, revision, person_id: person } = given;
    if (typeof item !== "string" || item.split(".").length !== 2 || !item.split(".").every(id => UUID.test(id))
        || typeof revision !== "string" || !revision || revision.length > 100) invalid();
    const phrase = words(plain(given.task, 255, ""));
    if (!phrase || given.to !== undefined && (typeof given.to !== "string" || given.to.length > 200)) invalid();
    if (this.#preparing.has(person)) fail(429, "proposal_limit");
    this.#preparing.add(person);
    try {
      const { active } = await this.connection(given), id = randomUUID();
      const initial = await this.db.tx(async tx => {
        await this.permissions.lock(tx);
        const access = await this.access(tx, given, item);
        access.programVersion = await requireProgram(tx, APP);
        await this.clean(tx, person);
        await this.withinLimit(tx, given, active);
        // A task already waiting must give the same answer for every proposed name.
        if (access.action === HANDOVER) {
          // Reserve before looking up a name, under the same lock as other preparations.
          // Keep the reservation for every failed match, including a real name paired with a false task.
          const [recent] = await tx.query(`SELECT count(*)::int AS n FROM oiksys_handover_attempts
            WHERE person_id=$1 AND connection_id=$2 AND at>$3`, [person, given.connection_id, this.now() - HANDOVER_WINDOW]);
          if (recent.n >= HANDOVER_LIMIT) fail(429, "handover_limit");
          await tx.run("INSERT INTO oiksys_handover_attempts (id, person_id, connection_id, at) VALUES ($1,$2,$3,$4)",
            [id, person, given.connection_id, this.now()]);
          try { Object.assign(access, await this.receiver(tx, person, access.client_id, item.split(".")[0], given.to)); }
          catch (error) {
            if (error instanceof ContextError && error.status === 404) return null; // Commit the attempt before refusing.
            throw error;
          }
        }
        return access;
      });
      // A name that did not match must not skip the cost of the task read and reveal the directory
      // by its timing. An ordinary list cannot bind an approval. Never store text supplied by an agent.
      const binding = initial ? { id, item, receiver: initial.receiver_id } : undefined;
      const result = await this.reads.read({ ...given, operation: MINE }, binding, initial?.programVersion, given.to === undefined ? FINISH : HANDOVER);
      if (result.status !== "complete") fail(409, result.status);
      if (!initial) hidden();
      const matches = result.items.filter(one => words(one.title).includes(phrase));
      const [task] = matches;
      if (matches.length !== 1 || task.id !== item || task.revision !== revision || task.client.id !== initial.client_id) hidden();
      const { one, active: current } = await this.connection(given);
      return await this.db.tx(async tx => {
        await this.permissions.lock(tx);
        const { client } = await this.access(tx, given, item, initial);
        await requireProgram(tx, APP, initial.programVersion);
        await this.withinLimit(tx, given, current, true);
        const [row] = await tx.query(`INSERT INTO oiksys_task_proposals
          (id, person_id, connection_id, generation, program, read_grant, action_grant, action, client_id, item, revision, title, state, made, result, receiver_id, receiver_name)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'prepared',$15,$16) RETURNING *`,
          [id, person, one.id, one.agents_generation, one.program, initial.read_grant, initial.action_grant,
            initial.action, client.id, item, revision, task.title, task.state, this.now(), initial.receiver_id ?? null, initial.receiver_name ?? null]);
        if (initial.action === HANDOVER) await tx.run("DELETE FROM oiksys_handover_attempts WHERE id=$1", [id]);
        await this.record(tx, row, "prepared");
        this.reads.check({ given });
        return visible(row, client, one);
      });
    } finally { this.#preparing.delete(person); }
  }

  async list(person) {
    const rows = await this.db.query("SELECT * FROM oiksys_task_proposals WHERE person_id=$1 AND result IN ('prepared','approved') ORDER BY made", [person]);
    if (!rows.length) return { proposals: [] };
    const { cuts, client } = this.reads.agents;
    const active = await cuts.read(() => client.of(person));
    const proposals = [];
    await this.permissions.snapshot(async tx => {
      for (const row of rows) {
        const proposal = await this.shown(tx, active, row);
        if (proposal) proposals.push(proposal);
      }
    });
    return { proposals };
  }

  async pending(tx, person, id) {
    const [row] = await tx.query("SELECT * FROM oiksys_task_proposals WHERE id=$1 AND person_id=$2", [id, person]);
    if (!row || row.result !== "prepared" || this.now() - row.made >= DAY) hidden();
    return row;
  }

  // This is the last live check made by the way out, after waiting for its turn.
  async approved(claims) {
    const [row] = await this.db.query(`SELECT * FROM oiksys_task_proposals WHERE id=$1 AND person_id=$2
      AND result='approved'`, [claims.approval, claims.sub]);
    if (!row || claims.aud !== APP || claims.canal !== undefined || claims.approved_item !== row.item
        || (claims.approved_receiver ?? null) !== row.receiver_id) hidden();
    const given = identity(row);
    await this.connection(given);
    if (!Number.isSafeInteger(claims.program_version)) hidden();
    await this.db.tx(async tx => {
      await this.permissions.lock(tx);
      await this.access(tx, given, row.item, row);
      await requireProgram(tx, APP, claims.program_version);
    });
    return { id: row.id, item: row.item, revision: row.revision, action: row.action, generation: row.generation,
      ...(row.receiver_id ? { receiver: row.receiver_id } : {}) };
  }

  async decide(person, input, issue) {
    exactly(input, ["id", "decision"]);
    const { id, decision } = input;
    if (typeof id !== "string" || !UUID.test(id) || !["approve", "discard"].includes(decision)) invalid();
    const approve = decision === "approve";
    if (approve) await this.connection(identity(await this.pending(this.db, person, id)));
    const row = await this.db.tx(async tx => {
      await this.permissions.lock(tx);
      const current = await this.pending(tx, person, id);
      if (approve) await this.access(tx, identity(current), current.item, current);
      const version = approve && await requireProgram(tx, APP);
      // Commit the decision before issuing any pass. A second device cannot claim the same row.
      const [taken] = await tx.query(`UPDATE oiksys_task_proposals SET decided=$2, result=$3, title=NULL, state=NULL,
        receiver_name=CASE WHEN $3='approved' THEN receiver_name ELSE NULL END
        WHERE id=$1 AND result='prepared' RETURNING *`, [id, this.now(), approve ? "approved" : "discarded"]);
      if (!taken) hidden();
      await this.record(tx, taken, taken.result);
      return { ...taken, program_version: version, title: current.title, state: current.state };
    });
    if (!approve) return { result: "discarded" };
    let result = "refused", reason = "unavailable";
    try {
      const token = await issue(row);
      await requireProgram(this.db, APP, row.program_version);
      const { fetchImpl } = this.reads;
      result = "unknown";
      const hand = row.action === HANDOVER;
      const response = await fetchImpl("http://gateway-plane-tasks:8080" + (hand ? PASS : HOME), {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(13_000),
        headers: { "X-Oiksys-Identity": token, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(hand ? { item: row.item, revision: row.revision, to: row.receiver_id }
          : { id: row.item, revision: row.revision, done: true }) });
      const value = await response.json();
      if (response.status === 200 && value?.done === true) result = "done";
      // Only Tareas' explicit 503 unavailable guarantees the change was not applied.
      // A broken gateway response or a lost reply after sending remains uncertain.
      else if ([401, 403, 404, 409, 422].includes(response.status)
          || response.status === 503 && value?.error?.code === "unavailable") {
        result = "refused";
        reason = ["changed", "only_inside", "no_key", "shared", "cannot_receive"].includes(value?.error?.code) ? value.error.code : "unavailable";
      }
    } catch { /* No retry. Tareas already reads back a lost reply from Plane. */ }
    const paused = await this.db.tx(async tx => {
      await this.permissions.lock(tx);
      // Restore only a guaranteed non-write. A lost response must never produce a second attempt.
      if (result === "refused") {
        const { enabled, version } = await programState(tx, APP);
        if (!enabled || version !== row.program_version) {
          const [waiting] = await tx.query(`UPDATE oiksys_task_proposals SET result='prepared', decided=NULL, title=$2, state=$3
            WHERE id=$1 AND result='approved' RETURNING id`, [id, row.title, row.state]);
          if (waiting) {
            await this.record(tx, row, "paused");
            return true;
          }
        }
      }
      const [updated] = await tx.query("UPDATE oiksys_task_proposals SET result=$2, receiver_name=NULL WHERE id=$1 AND result='approved' RETURNING id", [id, result]);
      if (updated) await this.record(tx, row, result);
    });
    if (paused) {
      await this.connection(identity(row));
      await this.permissions.snapshot(tx => this.access(tx, identity(row), row.item, row));
      fail(409, "program_off");
    }
    return result === "refused" ? { result, reason } : { result };
  }
}

export const proposalRoute = path => path === OWN;
export async function handleProposal(store, { method, search, person, body, issue }) {
  if (!store || !person) hidden();
  if (search) invalid();
  if (method === "GET") return store.list(person);
  if (method === "POST") return store.decide(person, await body(), issue);
  fail(405, "method_not_allowed");
}

export const createProposalService = ({ store, ...door }) => agentDoor({ ...door, scope: "apps:propose", most: 4096,
  routes: path => path === PREPARE ? body => store ? store.prepare(connected(body, "item", "revision", "task")) : hidden()
    : path === PREPARE_HANDOVER && (body => store ? store.prepare(connected(body, "item", "revision", "task", "to")) : hidden()) });
