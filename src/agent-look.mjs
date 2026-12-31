// What an agent looks at for its person in several places at once: the search (agent-search.mjs) and Inicio (agent-home.mjs). Who asks, in which clients and
// applications it may look, with the permissions of that moment, and the turn of each look.
import { programState } from "./agent-programs.mjs";
import { permitted, version } from "./app-reads.mjs";
import { fail } from "./context.mjs";
import { keyOwner } from "./permissions.mjs";

// How many looks of agents are in the portal at the same time. Each one takes several of the few connections that every page shares, so the rest wait
// their turn: no source runs out of time for the others, and nobody's page waits behind ten of them.
const TOGETHER = 2;
export const hidden = () => fail(404, "not_found");

/** `run()`, in its turn. */
export function inTurns(most) {
  const next = [];
  let looking = 0;
  return async run => {
    if (looking < most) looking++;
    else await new Promise(go => { next.push(go); });
    try { return await run(); }
    finally { const go = next.shift(); if (go) go(); else looking--; }
  };
}

export class AgentLook {
  /** `reads`: the AppReads, that knows the connection and the applications. `op`: the line of this look in «Permitir». `scope(tx, given, one)`, of each look: everything that decides what it answers, with a `mark`. */
  constructor(reads, { id, dueno, purpose }) {
    reads.looking ??= inTurns(TOGETHER);
    Object.assign(this, { reads, op: { id, dueno, purpose, stamp: version([id]) } });
  }
  /** Each look at the permissions, and at what the portal itself has. An application that takes long holds nobody's turn. */
  turn(run) { return this.reads.looking(run); }

  /** Who asks and what they let this agent do, in the transaction of whoever calls. The refusals are the ones of any other read. */
  async allowed(tx, given) {
    const who = await this.reads.holder(tx, given), grants = await tx.query(`SELECT id, operation, stamp FROM oiksys_app_read_grants
      WHERE person_id=$1 AND connection_id=$2 AND generation=$3 ORDER BY id`, [given.person_id, given.connection_id, given.agents_generation]);
    const has = op => grants.some(one => one.operation === op.id && one.stamp === op.stamp);
    if (!permitted(who, this.op) || !has(this.op)) hidden();
    return { who, grants, has };
  }
  /** The active clients that this person reads in that application. Of one that goes out with the key of each person, with the project of each client: its way out asks for it. */
  async clients(tx, person, app = null) {
    const [listed, inside] = await this.reads.context.permissions.reaches(person, [["clientes", "leer"], ...(app ? [[app, "leer"]] : [])], tx);
    const clients = await tx.query("SELECT id, name FROM oiksys_clients WHERE state='active' AND id = ANY($1) ORDER BY id", [[...listed].filter(id => !inside || inside.has(id))]);
    if (!app || keyOwner(app) !== "persona") return clients;
    const { proyectos } = await this.reads.context.permissions.clients(person, app, "leer", tx, true);
    return clients.map(one => ({ ...one, project: proyectos[one.id] ?? null }));
  }
  async administers(tx, person) { return (await this.reads.context.permissions.roles.effective({ id: person, is_guest: false }, tx)).can_manage_roles === true; }
  /** Whether it may look in that application, and why not. One that has a line of its own in «Permitir» stays closed until its person allows one: not for what is of the company,
   *  that says nothing of a client nor of what that line opens. That goes only to whoever administers, so to the rest it is nothing, also with the program turned off. */
  async inside(tx, given, { who, has }, op) {
    const ofCompany = op.por_cliente === false, clients = !ofCompany && permitted(who, op) ? await this.clients(tx, given.person_id, op.app.id) : [];
    const own = ofCompany ? [] : [...this.reads.reads.values()].filter(({ dueno }) => dueno === op.app.id);
    if (!(ofCompany ? permitted(who, op) && await this.administers(tx, given.person_id) : clients.length)) return { why: "none" };
    const { enabled, version: programVersion } = await programState(tx, op.app.id);
    if (!enabled) return { why: "disabled" };
    return own.length && !own.some(has) ? { why: "not_allowed" } : { clients, programVersion };
  }
  /** `run(tx, scope)`, with the connection asked again to whoever keeps it and nothing of the permissions moving meanwhile. Other looks go on beside it. */
  held(given, run) {
    const { db, permissions } = this.reads.context;
    return this.turn(async () => {
      const one = await this.reads.active({ given });
      return db.tx(async tx => { await permissions.share(tx); return run(tx, await this.scope(tx, given, one)); });
    });
  }
  /** Of which clients something came out, and never what it was. What was given of what is known of one, `{ client, id, version }`, is written where it always is. */
  async record(tx, given, clients, known) {
    const { context } = this.reads, person = given.person_id;
    await tx.run("INSERT INTO oiksys_app_reads (person_id, connection_id, program, operation, clients, at) VALUES ($1,$2,$3,$4,$5,$6)",
      [person, given.connection_id, given.program, this.op.id, JSON.stringify([...new Set(clients.filter(Boolean))]), context.now()]);
    for (const [client, all] of Map.groupBy(known, one => one.client)) await context.record(tx, person, given, client, all.map(({ id, version: which }) => ({ id, version: which })));
  }
}
