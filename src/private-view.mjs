// A personal view belongs to one signed-in document and one successful build.
// No mode in a link, cookie, agent reply or the page's own frame.
import { isCompany } from "../public/_frame/v1/known-topics.js";
import { version } from "./app-reads.mjs";
import { MY_CLIENTS_SCHEMA } from "./my-clients.mjs";
import { myName, MY_TEAM_SCHEMA } from "./my-team.mjs";
import { pageAnswer, pageScope } from "./private-reads.mjs";
import { randomToken } from "./session-store.mjs";

export function privateView({ pages, origin, now }) {
  const { reads, db } = pages, { context } = reads;
  const { permissions } = context;
  const tickets = new Map();

  // The ticket on the button is a single-use CSRF challenge. After the press a different
  // ticket stays in the outer document. Neither goes into history or an address.
  function issue(session, row, active, mark) {
    const key = randomToken(), at = now();
    for (const [id, one] of tickets) if (one.until <= at) tickets.delete(id);
    if (tickets.size >= 4096) tickets.delete(tickets.keys().next().value);
    tickets.set(key, { session: session.id, id: row.id, displayed: row.displayed, active, mark, until: session.expires });
    return key;
  }

  function ticket(session, row, key, active) {
    const one = tickets.get(key);
    if (!one || one.session !== session.id || one.id !== row.id || one.displayed !== row.displayed ||
        one.active !== active || one.until <= now()) return null;
    return one;
  }

  // This is the connection that supplied the displayed source, never the last one
  // to look at it or the one that submitted an unsuccessful replacement.
  async function current(session, row, mode = "read") {
    const [given] = await db.query(`SELECT g.person_id, g.connection_id, g.generation AS agents_generation, g.id AS grant_id
      FROM oiksys_private_pages p JOIN oiksys_app_read_grants g ON p.writer_grant=g.id AND p.person_id=g.person_id
      WHERE p.person_id=$1 AND p.id=$2 AND p.displayed=$3 AND p.writer_revision=p.displayed
      AND g.operation=$4 AND g.stamp=$5`, [session.user.id, row.id, row.displayed, pages.op.id, pages.op.stamp]);
    if (!given) return null;
    const one = await reads.active({ given });
    if (one.draft_clients !== true || !["read", "write"].includes(one.areas.context)) return null;
    return db.tx(async tx => {
      await permissions.share(tx);
      const held = await pages.allowed(tx, given), { who, grants } = held;
      if (!grants.some(g => g.id === given.grant_id) || !who.permisos.clientes?.leer || !who.permisos.context?.leer) return null;
      const person = session.user.id;
      // get_client_context admits only the intersection of the directory and context.
      // Even if the portal also knows a project, logo or extra card fields, omit them.
      await permissions.checkCatalogue(person, tx, ["context"]);
      if (mode === "offer") return true;
      const clients = (await context.readable(tx, person))
        .filter(({ name }) => !isCompany(name))
        .map(({ id, name }) => ({ id, name, plane_project_id: null }))
        .sort((a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id));
      // whoami reads identities, even if a linked program uses a different name.
      // No agent operation gives the roster with its ids.
      const nameOf = "(SELECT name FROM identities WHERE user_id=$1) AS name";
      const livePage = `WHERE person_id=$1 AND id=$2 AND displayed=$3
        AND writer_grant=$4 AND writer_revision=displayed AND expires>$5
        AND EXISTS (SELECT 1 FROM sessions WHERE id=$6 AND expires>$5)`;
      // Only a verified press can record a choice. Reopening and each read require
      // the original grant and display, and never write back a choice of their own.
      const [live] = await tx.query(mode === "choose"
        ? `UPDATE oiksys_private_pages SET personal_revision=displayed, personal_grant=writer_grant
           ${livePage} RETURNING ${nameOf}`
        : `SELECT ${nameOf} FROM oiksys_private_pages ${livePage}
           AND personal_revision=displayed AND personal_grant=writer_grant`,
        [person, row.id, row.displayed, given.grant_id, now(), session.id]);
      if (!live) return null;
      const extra = await pageScope(tx, reads, given, held, row.details, clients, one);
      reads.check({ given });
      const name = myName({ id: person, display_name: live.name });
      return {
        mark: version([given.grant_id, name, clients, extra.mark]), extra,
        "bff.my-clients": { schema_version: MY_CLIENTS_SCHEMA, plane_membership_known: false, clients },
        "bff.my-name": name,
        "bff.my-team": { schema_version: MY_TEAM_SCHEMA, people: name.name ? [{ id: name.id, name: name.name }] : [] },
      };
    });
  }

  function activate(session, row, allowed) {
    return allowed && { key: issue(session, row, true, allowed.mark), missing: allowed.extra.missing };
  }

  async function check(session, row, key) {
    const active = ticket(session, row, key, true);
    if (!active) return null;
    const answer = await current(session, row).catch(() => null);
    // A stale sheet must not print after losing a client or operation.
    if (answer?.mark === active.mark && ticket(session, row, key, true)) return answer;
    tickets.delete(key);
    return null;
  }

  return {
    async offer(session, row) {
      return await current(session, row, "offer").catch(() => null) ? issue(session, row, false) : null;
    },
    async offered(session, row, key) {
      return Boolean(ticket(session, row, key, false) && await current(session, row, "offer").catch(() => null));
    },
    async open(req, session, row) {
      const h = req.headers;
      if (req.method === "GET" && h["sec-fetch-dest"] === "document" && row.remembered) {
        const allowed = await current(session, row).catch(() => null);
        return activate(session, row, allowed);
      }
      if (req.method !== "POST" || h.origin !== origin || h["sec-fetch-site"] !== "same-origin" ||
          h["sec-fetch-dest"] !== "document" ||
          h["sec-fetch-user"] !== "?1" || h["content-type"] !== "application/x-www-form-urlencoded") return null;
      let body = "";
      for await (const chunk of req) {
        if (body.length + chunk.length > 128) return null;
        body += chunk;
      }
      const key = /^view=([\w-]{43})$/.exec(body)?.[1];
      if (!ticket(session, row, key, false)) return null;
      tickets.delete(key);
      const allowed = await current(session, row, "choose").catch(() => null);
      return activate(session, row, allowed);
    },
    async read(session, row, key, capability) {
      const current = await check(session, row, key);
      if (!current || !capability) return current;
      if (!row.details.includes(capability)) return current[capability];
      const result = await pageAnswer(reads, current.extra, capability);
      return await check(session, row, key) && result;
    },
  };
}
