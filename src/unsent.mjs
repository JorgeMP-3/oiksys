// What a person has written in Inicio over something that waits for them, and has not sent (oiksys.unsent.v1): the correction of what their
// agent prepared, or an answer half written. Only they read it, in any of their pages, and it goes with what it was written over
// (68_unsent_words.sql). No agent hears of it: nothing that answers an agent reads this table (tests/unsent.test.mjs).
import { exactly, fail, invalid, iso } from "./context.mjs";
import { UUID } from "./roles.mjs";

const OWN = "/api/bff/v1/unsent", KINDS = ["change", "send", "request", "say"], MOST = 16_000;

export const unsentRoute = path => path === OWN;
/** Whether this person has words of theirs over it. While there are, the ones of an agent do not go in their place. */
export const hasUnsent = async (tx, person, thing) => (await tx.query("SELECT 1 FROM oiksys_unsent WHERE person=$1 AND thing=$2", [person, thing])).length > 0;
/** Those words, or null. */
export const unsentOf = async (tx, person, thing) => { const [one] = await tx.query("SELECT words FROM oiksys_unsent WHERE person=$1 AND thing=$2", [person, thing]); return one ? JSON.parse(one.words) : null; };
/** Keeps them. The last ones are the ones that count, from whatever page they come. */
export const keepUnsent = (tx, person, thing, { words, mark, at }) => tx.run(`INSERT INTO oiksys_unsent (person, thing, words, mark, at) VALUES ($1,$2,$3,$4,$5)
  ON CONFLICT (person, thing) DO UPDATE SET words=$3, mark=$4, at=$5`, [person, thing, JSON.stringify(words), mark, at]);

export class Unsent {
  /** `changes`: the lists of changes, or null in a company without agents. */
  constructor({ requests, changes }) { Object.assign(this, { requests, changes, db: requests.db, permissions: requests.permissions, now: requests.now }); }

  /** `me`: `id`, and `person`, whose the changes are, or null when nobody knows. */
  async list(me) {
    const rows = await this.db.query("SELECT person, thing, words, mark, at FROM oiksys_unsent WHERE person=ANY($1) ORDER BY at", [[me.id, me.person].filter(Boolean)]);
    if (!rows.length) return { unsent: [] };
    const waits = this.changes && rows.some(({ thing }) => thing.startsWith("change:")) ? new Set((await this.changes.list(me.person)).proposals.filter(({ state }) => state === "prepared").map(({ id }) => "change:" + id)) : new Set();
    return this.permissions.snapshot(async tx => {
      const unsent = [];
      for (const { thing, words, mark, at } of rows) {
        const [kind, id] = thing.split(":");
        if (kind === "change" ? waits.has(thing) : await this.requests.waits(tx, me, id, kind)) unsent.push({ thing, words: JSON.parse(words), mark, at: iso(at) });
      }
      return { unsent };
    });
  }
  /**
   * Keeps them, or leaves none with `words: null`. Of what does not wait for them any more nothing is kept, except over a change that its agent took back while they wrote: those go to what stays of it
   * in Inicio, and `over` says it, so that the page does not let them go on writing over nothing.
   */
  async put(me, { thing, mark, words }, authorized) {
    const [kind, id] = thing.split(":"), person = kind === "change" ? me.person : me.id;
    if (!person) fail(404, "not_found");
    const over = await this.db.tx(async tx => {
      await this.permissions.share(tx);
      if (!await authorized(tx)) fail(403, "forbidden");
      // The row waits here for a yes that is being given, and that yes for this: what it erases is never written after it.
      const [row] = await (kind === "change" ? tx.query("SELECT * FROM oiksys_proposals WHERE id=$1 AND person_id=$2 FOR UPDATE", [id, person]) : tx.query("SELECT 1 FROM oiksys_requests WHERE id=$1 FOR SHARE", [id]));
      if (kind === "change" && row && row.result !== "prepared" && await this.changes?.late(tx, row, words)) return true;
      if (!row || kind === "change" && row.result !== "prepared" || kind !== "change" && !await this.requests.waits(tx, me, id, kind)) fail(404, "not_found");
      if (words) await keepUnsent(tx, person, thing, { words, mark, at: this.now() }); else await tx.run("DELETE FROM oiksys_unsent WHERE person=$1 AND thing=$2", [person, thing]);
    });
    return { kept: words !== null, ...(over ? { over } : {}) };
  }
}

function given(body) {
  exactly(body, ["thing", "mark", "words"]);
  const { thing, mark, words } = body, [kind, id, ...more] = typeof thing === "string" ? thing.split(":") : [];
  if (!KINDS.includes(kind) || !UUID.test(id ?? "") || more.length || typeof mark !== "string" || !UUID.test(mark)) invalid();
  if (words !== null && (typeof words !== "object" || Array.isArray(words) || JSON.stringify(words).length > MOST)) invalid();
  return { thing: `${kind}:${id.toLowerCase()}`, mark: mark.toLowerCase(), words };
}
/** The caller has checked the session, and `Origin` and CSRF in a write. `authorized(tx)`: who the person is now, inside the transaction that writes. */
export async function handleUnsent(store, { search, method, identity, personId, body, authorized }) {
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  if (!["GET", "PUT"].includes(method)) fail(405, "method_not_allowed");
  const me = { id: identity.id, owner: identity.is_owner === true, person: await personId() };
  return method === "GET" ? store.list(me) : store.put(me, given(await body()), authorized);
}
