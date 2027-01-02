// Reads by the agent of a person. Neither end of the call takes an address from the agent.
import { LETTERS, RECENT, REPLY, mailContacts } from "./mail-reply.mjs";
import { createHash } from "node:crypto";
import { agentDoor, connected, ContextError, fail } from "./context.mjs";
import { OURS, programLabel, programState, requireProgram } from "./agent-programs.mjs";
import { ACTION_LABELS, INSTALLED } from "./modules.mjs";
import { clientCalled, INPUTS, inputOf, resultOf } from "./app-read-schema.mjs";

const LIST = "/internal/app-reads/v1/list";
const READ = "/internal/app-reads/v1/read";
const FIND = "/internal/app-reads/v1/search";
const LOOK = "/internal/app-reads/v1/home";
const LEAVE = "/internal/app-reads/v1/leave";
const ACTIVITY = "/internal/app-reads/v1/activity";
const GUIDES = "/internal/app-reads/v1/guides";
const CHANNEL = "slack.recent@1";
const hidden = () => fail(404, "not_found");
export const version = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Manifest objects have no key order. Arrays, including the list of statuses, do.
export function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

// What is of a person and of no client, such as their mailbox, does not depend on the clients that they have. The search of the portal
// and Inicio ask for no permission of their own: each one gives what that person has.
export const permitted = (who, op) => OURS.has(op.dueno) ? who?.member_type === "team" : who?.role && who.permisos[op.dueno]?.leer && (op.por_cliente === false || who.permisos.clientes?.leer);
/** Whether this person may leave this change prepared with this connection: the permission for it, and a connection that can write. A read needs neither. */
export function mayPropose(who, op, one) {
  if (op.tipo !== "accion") return true;
  const grant = who?.permisos[op.dueno]?.[op.permission];
  return one.areas.mcp === "write" && who?.permisos.mcp?.editar === "*" && (grant === "*" || Array.isArray(grant) && grant.length > 0);
}

/** Whether «Permitir» is all that is missing: its person may allow this to this connection, and has not. */
const lacksLine = (who, op, one, granted) => permitted(who, op) && mayPropose(who, op, one) && !granted(op);

// What each installed program offers to the agent of a person: what it reads (`reads`), the changes that it only prepares (`actions`) and, by its
// application, where the search of the portal looks too (`searches`): that one has no line of its own in «Permitir». `unsearched`: the ones that a person
// finds with that search and an agent does not, because the installed card is of before or nobody confirmed that when it was installed. `homes` and
// `unhomed`: the same of what it sends to Inicio.
function catalogue(signer) {
  const activitySources = new Map(), reads = new Map(), actions = new Map(), searches = new Map(), unsearched = [], homes = new Map(), unhomed = [];
  for (const app of INSTALLED.values()) {
    if (!signer?.allowsMember(app.id, "team")) continue;
    for (const op of app.manifest.agent_operations ?? []) {
      const id = op.id + "@" + op.version, instance = app.readInstances[id];
      if (!instance) continue;
      // The client read also depends on the way this channel is found and read.
      const recipe = id === CHANNEL ? [ordered(app.manifest.agent_operations.find(one => one.id + "@" + one.version === op.mcp.channel).mcp)] : [];
      const stamp = version([instance, ordered(op), app.outside, ...recipe]), gateway = "http://gateway-" + app.id + ":8080";
      if (op.tipo === "accion") {
        actions.set(id, { ...op, id, stamp, gateway, program: app.program, app: app.program ?? app.label, outsideMcp: app.mcp, bot: app.bot, permission: op.permisos[0].split(":")[1],
          listed: { id, purpose: op.purpose, app: app.label, input: op.input } });
        continue;
      }
      if (op.tipo === "activity") {
        activitySources.set(app.id, { ...op, id, stamp, url: gateway + op.path, app });
        continue;
      }
      if (op.tipo === "busqueda") {
        searches.set(app.id, { ...op, id, url: gateway + op.path, app: { id: app.id, label: app.label, icon: "", search: op.path, href: `/${app.path}/` } });
        continue;
      }
      if (op.tipo === "inicio") {
        homes.set(app.id, { ...op, id, url: gateway + op.path, app: { id: app.id, label: app.label, menu: app.manifest.interfaz.menu !== false } });
        continue;
      }
      const previousStamp = id === CHANNEL ? stamp : version([instance, op, app.outside]), helped = Object.entries(op.input).filter(([, { help }]) => help);
      reads.set(id, { ...op, id, stamp, previousStamp, url: gateway + op.path,
        listed: { id, purpose: op.purpose, inputs: Object.keys(op.input), ...(helped.length ? { help: Object.fromEntries(helped.map(([name, { help }]) => [name, help])) } : {}) } });
    }
    if (app.manifest.interfaz?.busqueda && !searches.has(app.id)) unsearched.push({ dueno: app.id, label: app.label });
    if (app.manifest.interfaz?.inicio && !homes.has(app.id)) unhomed.push({ dueno: app.id, label: app.label, por_cliente: app.perClient });
  }
  return { activitySources, reads, actions, searches, unsearched, homes, unhomed };
}

export class AppReads {
  #calls = new Map();
  activity = null; // What was done, for whoever administers (agent-activity.mjs).
  search = null; // The search of the portal for an agent (agent-search.mjs), where it is on.
  home = null; // Inicio, for an agent (agent-home.mjs).
  guides = null; // The guides of Ayuda, for an agent (agent-guides.mjs).
  left = null; // What an agent leaves there for its person (left-waiting.mjs).
  granting = new Set(); // Pending PUTs in this portal, registered before even looking up the session.
  rewording = async () => {}; // What waits because of the words that a line had before (proposals.mjs), where agents prepare changes.

  constructor({ context, agents, signer, fetchImpl, noun = () => null }) {
    Object.assign(this, { context, agents, signer, fetchImpl, noun });
    Object.assign(this, catalogue(signer));
  }
  /** What the portal itself does for an agent. None is in the list of what it can ask: each one has a tool of its own. */
  get #ours() { return [this.home, this.left, this.search, this.pages, this.activity].filter(Boolean).map(({ op }) => op); }
  /** What a person allows apart from the changes: Inicio, what is left there, the search of the portal, and what each program reads. */
  get readable() { return [...this.#ours, ...this.reads.values()]; }

  // A wildcard or a stale grant can have no active client behind it. Neither discloses a switch
  // or which permissions would be needed. Keep the scope check here, never in the agent.
  async #visiblePrograms(tx, person, ids) {
    const visible = new Map(), apps = [];
    for (const id of ids) {
      if (OURS.has(id) || INSTALLED.get(id)?.perClient === false) visible.set(id, null);
      else apps.push(id);
    }
    if (!apps.length) return visible;
    const [clients, ...scopes] = await this.context.permissions.reaches(person,
      [["clientes", "leer"], ...apps.map(id => [id, "leer"])], tx);
    apps.forEach((id, i) => {
      const shared = clients.intersection(scopes[i]);
      if (shared.size) visible.set(id, shared);
    });
    return visible;
  }

  // For a client-scoped change, the permission must reach an active client this person can read.
  // A missing application permission already has its own public label. Ask for both together.
  async #blockedChanges(tx, person, permissions, visible, known, missing) {
    const blocked = new Set(missing), scoped = [];
    for (const op of known) {
      if (blocked.has(op)) continue;
      const grant = permissions[op.dueno][op.permission];
      if (grant === "*") blocked.add(op);
      else if (visible.get(op.dueno) && Array.isArray(grant) && grant.length) scoped.push(op);
    }
    if (scoped.length) {
      const scopes = await this.context.permissions.reaches(person, scoped.map(op => [op.dueno, op.permission]), tx);
      scoped.forEach((op, i) => { if (!visible.get(op.dueno).isDisjointFrom(scopes[i])) blocked.add(op); });
    }
    return known.filter(op => blocked.has(op)).map(op => ({ app: op.listed.app, purpose: op.purpose }));
  }

  // The portal is updated before its applications. While the installed declarations
  // still have their original order, carry over only exact matches from that portal.
  async prepare() {
    if (!this.reads.size) return;
    await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      for (const { id, stamp, previousStamp } of this.reads.values()) {
        if (stamp !== previousStamp) await tx.run(`UPDATE oiksys_app_read_grants SET stamp=$1
          WHERE operation=$2 AND stamp=$3`, [stamp, id, previousStamp]);
      }
    });
  }

  // The company record is only offered to whoever administers, even if somebody else knows its stamp.
  async mayRead(tx, person, op) {
    return op !== this.activity?.op || this.activity.administers(tx, person);
  }

  // Even if a permission was lost, its person can still remove a stored consent.
  async offered(person) {
    const choices = [...this.readable, ...this.actions.values()];
    if (!choices.length) return () => [];
    return this.context.permissions.snapshot(async tx => {
      const who = await this.context.permissions.person(person, tx);
      const manages = await this.activity?.administers(tx, person);
      const grants = await tx.query("SELECT connection_id, generation, stamp FROM oiksys_app_read_grants WHERE person_id=$1", [person]);
      const off = new Set();
      for (const id of new Set(choices.filter(op => permitted(who, op)).map(op => op.dueno))) {
        if (!(await programState(tx, id)).enabled) off.add(id);
      }
      const disabled = await this.#visiblePrograms(tx, person, off);
      return (one, may) => choices.flatMap(op => {
        const allowed = grants.some(g => g.connection_id === one.id && g.generation === one.agents_generation && g.stamp === op.stamp);
        const readsProgram = (op !== this.activity?.op || manages) && may && ["read", "write"].includes(one.areas.mcp) && permitted(who, op);
        return allowed || readsProgram && mayPropose(who, op, one) ? [{ id: op.id, app: programLabel(op.dueno), purpose: op.purpose, stamp: op.stamp, allowed,
          ...(readsProgram && disabled.has(op.dueno) ? { disabled: programLabel(op.dueno) } : {}),
          ...(op.tipo === "accion" ? { proposal: true } : {}) }] : [];
      });
    });
  }

  // The connection must still be held by the same person, with the same generation and permission.
  async connection(person, id) {
    const found = (await this.agents.cuts.read(() => this.agents.client.of(person))).find(one => one.id === id);
    if (!found || found.ended_at !== null || !["read", "write"].includes(found.areas.mcp)) hidden();
    return found;
  }

  async holder(tx, given) {
    const person = await this.context.holder(tx, given).catch(error => {
      if (error instanceof ContextError && error.status === 403) hidden();
      throw error;
    });
    return this.context.permissions.person(person, tx);
  }

  async access(tx, call) {
    const { given, op } = call, person = given.person_id;
    const who = await this.holder(tx, given);
    const [grant] = await tx.query(`SELECT id FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2
      AND generation=$3 AND operation=$4 AND stamp=$5`, [person, given.connection_id, given.agents_generation, op?.id ?? "", op?.stamp ?? ""]);
    if (!grant || !op || !permitted(who, op) || call.grant && call.grant !== grant.id) hidden();
    call.grant = grant.id;
    inputOf(op, given);
    if (op.por_cliente === false) return [];
    const permissions = this.context.permissions;
    const listed = await permissions.clients(person, "clientes", "leer", tx);
    const { clientes, proyectos } = await permissions.clients(person, op.dueno, "leer", tx, Boolean(op.salida));
    const open = new Set(listed.clientes);
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state='active' AND id = ANY($1) ORDER BY id",
      [clientes.filter(id => open.has(id))]);
    if (given.client !== undefined) {
      // The same names as to prepare a change. Of nobody, of two or not theirs is one answer. Here the read itself is allowed, so it can be told from what is not.
      const client = clientCalled(rows, given.client, { part: true }) ?? fail(404, "not_found", { reason: "no_client" });
      // The contacts are part of the live authorization version too, but never of the read record.
      if ([RECENT, CHANNEL].includes(op.id)) client.contacts = await mailContacts(tx, client.id);
      return [client];
    }
    return rows.map(row => ({ ...row, project: proyectos?.[row.id] ?? null }));
  }

  async consent(personId, attempt, allow) {
    const { id, stamp } = attempt;
    const choices = attempt.proposal ? [...this.actions.values()] : this.readable;
    // What its person takes off is taken off also from a page that was open while the application changed: that line has other words now, and the consent to the ones of before is still kept.
    const op = choices.find(one => one.stamp === stamp) ?? (allow ? hidden() : null);
    const person = await personId() ?? fail(403, "forbidden");
    if (!allow) {
      for (const pending of this.granting) {
        if (pending.id === id && pending.stamp === stamp) pending.withdrawn.add(person);
      }
    }
    const one = allow ? await this.connection(person, id) : null;
    return this.saveConsent(person, op, one, attempt);
  }

  async saveConsent(person, op, one, { id, stamp, withdrawn }) {
    return this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      if (!one) {
        const gone = await tx.run("DELETE FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 AND stamp=$3", [person, id, stamp]);
        if (!op && !gone) hidden();
        // What was left in Inicio with that line goes in the same step: allowed again, it does not come back.
        await this.left?.taken(tx, person, id);
      } else {
        const who = await this.holder(tx, { ...one, connection_id: id });
        // Once we own the lock a later DELETE must follow this write. A completed one already marked it.
        if (withdrawn.has(person) || !await this.mayRead(tx, person, op) || !permitted(who, op) || !mayPropose(who, op, one)) hidden();
        // A changed definition or a new connection generation must get a new id. A waiting
        // change remembers both grant ids and must not survive a fresh consent. Its person is told why.
        await this.rewording(tx, person, [one]);
        await tx.run(`DELETE FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 AND operation=$3
          AND (generation<>$4 OR stamp<>$5)`, [person, id, op.id, one.agents_generation, stamp]);
        await tx.run(`INSERT INTO oiksys_app_read_grants (person_id, connection_id, generation, operation, stamp, at)
          VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (person_id, connection_id, operation) DO UPDATE
          SET generation=EXCLUDED.generation, stamp=EXCLUDED.stamp, at=EXCLUDED.at`,
          [person, id, one.agents_generation, op.id, stamp, this.context.now()]);
      }
      return { allowed: Boolean(one) };
    });
  }

  check({ given, claims }) {
    if (this.context.cuts.has(given.connection_id, given.person_id)
        || claims && this.context.now() >= claims.exp * 1000) hidden();
  }

  async active(call) {
    this.check(call);
    const one = await this.connection(call.given.person_id, call.given.connection_id);
    if (one.agents_generation !== call.given.agents_generation) hidden();
    return one;
  }

  async current(tx, call) {
    const clients = await (call.access ? call.access(tx) : this.access(tx, call));
    this.check(call);
    if (version(clients) !== call.claims.authorization_version) hidden();
    await requireProgram(tx, call.op.dueno, call.programVersion);
    return clients;
  }

  // The signer and the peer were checked by the identity handler. No browser session or reusable snapshot.
  async me(claims) {
    const call = this.#calls.get(claims.jti);
    if (!call || claims.aud !== call.op.dueno || claims.operation !== call.op.id || claims.sub !== call.given.person_id
        || claims.connection_id !== call.given.connection_id || claims.authorization_version !== call.claims.authorization_version) hidden();
    await this.active(call);
    // What an application sends to Inicio and is of the company goes only to whoever administers, and it has nobody else to ask. The rest is not told it.
    const ofCompany = call.op.tipo === "inicio" && call.op.por_cliente === false, { permissions } = this.context;
    const { clients, manages } = await this.context.db.tx(async tx => {
      await permissions.share(tx);
      return { clients: await this.current(tx, call), manages: ofCompany && (await permissions.roles.effective({ id: claims.sub, is_guest: false }, tx)).can_manage_roles === true };
    });
    if (this.#calls.get(claims.jti) !== call) hidden();
    const asked = INPUTS.filter(name => name !== "client" && call.given[name] !== undefined);
    return { schema_version: "oiksys.identity.v1", user: { id: claims.sub, member_type: "team" },
      authorization_version: claims.authorization_version, valid_until: new Date(claims.exp * 1000).toISOString(),
      // Of whom, since when or of which place the person asks. The program hears it from here, and neither from the agent nor in an address.
      ...(call.asks ? { input: call.asks } : asked.length ? { input: Object.fromEntries(asked.map(name => [name, call.given[name]])) } : {}),
      ...(ofCompany ? { capabilities: { manage_people: manages } } : {}),
      ...([RECENT, CHANNEL].includes(call.op.id) ? { contacts: clients[0].contacts } : {}),
      ...(call.op.id === CHANNEL ? { client_name: clients[0].name } : {}),
      agents_generation: call.given.agents_generation, clientes: clients.map(({ id }) => ({ id, nivel: "read" })),
      proyectos: Object.fromEntries(clients.filter(one => one.project).map(one => [one.id, one.project])) };
  }

  /** The first of these that only lacks «Permitir», as `list` names it in `not_allowed`: `{ app, purpose }`. Null when something else is missing too: that is not said. */
  async lacking(tx, given, one, ops) {
    const who = await this.holder(tx, given), grants = await tx.query(`SELECT operation, stamp FROM oiksys_app_read_grants
      WHERE person_id=$1 AND connection_id=$2 AND generation=$3`, [given.person_id, given.connection_id, given.agents_generation]);
    const granted = op => grants.some(g => g.operation === op.id && g.stamp === op.stamp), op = ops.find(own => !granted(own));
    return op && lacksLine(who, op, one, granted) && (await programState(tx, op.dueno)).enabled ? { app: programLabel(op.dueno), purpose: op.purpose } : null;
  }

  async list(given) {
    try {
      const one = await this.active({ given });
      const found = await this.context.db.tx(async tx => {
        await this.context.permissions.lock(tx);
        const who = await this.holder(tx, given);
        const grants = await tx.query(`SELECT operation, stamp FROM oiksys_app_read_grants
          WHERE person_id=$1 AND connection_id=$2 AND generation=$3`, [given.person_id, given.connection_id, given.agents_generation]);
        const changes = [...this.actions.values()], granted = op => grants.some(g => g.operation === op.id && g.stamp === op.stamp);
        // What this person may allow to this connection: the same as Mi perfil offers.
        const manages = await this.activity?.administers(tx, given.person_id);
        const may = [...this.readable, ...changes].filter(op => (op !== this.activity?.op || manages) && permitted(who, op) && mayPropose(who, op, one));
        const allowed = may.filter(op => !OURS.has(op.dueno) && granted(op)
          && (op.id !== REPLY || grants.some(g => g.operation === LETTERS && g.stamp === this.reads.get(LETTERS)?.stamp)));
        const ids = new Set(allowed.map(op => op.dueno));
        const visible = await this.#visiblePrograms(tx, given.person_id, ids);
        const enabled = new Set(), disabled = new Set();
        for (const id of new Set(may.map(op => op.dueno))) {
          if ((await programState(tx, id)).enabled) enabled.add(id);
          else if (visible.has(id)) disabled.add(programLabel(id));
        }
        const result = { operations: [], changes: [] };
        for (const op of allowed) if (enabled.has(op.dueno)) {
          (op.tipo === "accion" ? result.changes : result.operations).push(op.listed);
        }
        if (disabled.size) result.disabled = [...disabled];
        // What only lacks «Permitir», with the name that it has in Mi perfil. Neither the name nor the `id` allows anything, and no input goes with them: whoever looks for one of these
        // among the operations or the changes finds there that it is off, and not that it does not exist. The search and Inicio are no operation: they have a tool each.
        const waiting = may.filter(op => enabled.has(op.dueno) && lacksLine(who, op, one, granted));
        if (waiting.length) result.not_allowed = waiting.map(op => ({ app: programLabel(op.dueno), purpose: op.purpose, ...(OURS.has(op.dueno) ? {} : { id: op.id, kind: op.tipo === "accion" ? "change" : "read" }) }));
        // A missing personal permission is different from consent withheld on this connection.
        // Only give labels for a program the agent can already use. No targets or callable inputs.
        const known = changes.filter(op => enabled.has(op.dueno) && visible.has(op.dueno));
        const missing = known.filter(op => !who.permisos[op.dueno][op.permission] && ACTION_LABELS[op.dueno]?.[op.permission]);
        if (missing.length) result.missing_permissions = missing.map(op => ({
          app: op.listed.app, purpose: op.purpose, permission: ACTION_LABELS[op.dueno][op.permission]
        }));
        // A connection limited to reading by its person would still be unable to prepare after an administrator's grant.
        if (known.length && one.areas.mcp === "write" && who.permisos.mcp?.editar !== "*") {
          const blocked = await this.#blockedChanges(tx, given.person_id, who.permisos, visible, known, missing);
          if (blocked.length) result.agent_read_only = {
            changes: blocked,
            search: Boolean(this.search && enabled.has(this.search.op.dueno) && granted(this.search.op))
          };
        }
        return result;
      });
      this.check({ given });
      return found;
    } catch (error) {
      if (error instanceof ContextError && error.status === 404) return { operations: [], changes: [] };
      throw error;
    }
  }

  // One live call to a program, with a pass of the agent that is good only until its answer has been read.
  async ask(call, clients, url, body, read, wait = 12_000) {
    const { given, op } = call, now = this.context.now();
    const { token, claims } = this.signer.issue({ user: { id: given.person_id, member_type: "team", email: null, email_verified: false, language: "es" },
      authorization_version: version(clients), audience: op.dueno, canal: "agent", connection_id: given.connection_id, operation: op.id, startedAt: now, now });
    call.claims = claims;
    this.#calls.set(claims.jti, call);
    try {
      return await read(await this.fetchImpl(url, { method: body ? "POST" : "GET", redirect: "manual", signal: AbortSignal.timeout(wait),
        headers: { "X-Oiksys-Identity": token, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) }));
    } catch (error) {
      // The application may have refused its own identity check after a cut.
      await this.active(call);
      await this.context.permissions.snapshot(tx => this.current(tx, call));
      throw error;
    } finally { this.#calls.delete(claims.jti); }
  }

  async read(given) {
    await this.active({ given });
    const op = this.reads.get(given.operation), call = { given, op }, began = this.context.now();
    const clients = await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      const allowed = await this.access(tx, call);
      // With both read permissions but no active clients, a calendar is empty. A disabled program is still hidden.
      if (op.por_cliente !== false && !allowed.length && (!op.input.period || !(await programState(tx, op.dueno)).enabled)) hidden();
      call.programVersion = await requireProgram(tx, op.dueno);
      return allowed;
    });
    this.check(call);
    const result = await this.ask(call, clients, op.url, null, response => resultOf(response, op, clients));
    await this.active(call);
    const items = await this.context.db.tx(async tx => {
      await this.context.permissions.lock(tx);
      await this.current(tx, call);
      await tx.run("INSERT INTO oiksys_app_reads (person_id, connection_id, program, operation, clients, at) VALUES ($1,$2,$3,$4,$5,$6)",
        [given.person_id, given.connection_id, given.program, op.id, JSON.stringify(clients.filter(one => !op.salida || one.project).map(one => one.id)), this.context.now()]);
      return this.left ? this.left.marked(tx, given, op, result.items, began) : result.items;
    });
    this.check(call);
    // With a part of the name, whose it is has to be said, also when there is nothing.
    const noun = this.noun(), named = given.client === undefined ? {} : { client: clients[0].name };
    return { ...result, items, ...named, ...(noun ? { client_noun: noun } : {}) };
  }
}

export const createAppReadService = ({ store, ...door }) => agentDoor({ ...door, scope: "apps:read", most: 4096,
  routes: path => path === LIST ? body => store ? store.list(connected(body)) : { operations: [], changes: [] }
    : path === FIND ? body => store?.search ? store.search.find(connected(body, "words")) : hidden()
    : path === GUIDES ? body => store?.guides ? store.guides.find(connected(body, "words")) : hidden()
    : path === ACTIVITY ? body => store?.activity ? store.activity.look(connected(body, "filter")) : hidden()
    : path === LOOK ? body => store?.home ? store.home.look(connected(body)) : hidden()
    : path === LEAVE ? body => store?.left ? store.left.leave(connected(body, "waiting", "answered")) : hidden()
    : path === READ && (body => store ? store.read(connected(body, "operation", ...INPUTS.filter(name => Object.hasOwn(body ?? {}, name)))) : hidden()) });
