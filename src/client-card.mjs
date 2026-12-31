// What a client looks like, what it is and who to talk to there (oiksys.client-card.v1). Whoever sees the client sees all of it, by the same
// rule as the list of clients (`seenClients`), and whoever may write what is known of it writes this too. The permission is asked here on every
// read, also of the logo, and on every write, in its own transaction.
import { randomUUID } from "node:crypto";
import { exactly, fail, invalid, iso, written } from "./context.mjs";
import { LOOK, lookOf, seenClients } from "./my-clients.mjs";
import { drawInTurn, pixelPng } from "./pixel-png.mjs";
import { sharing } from "./client-sharing.mjs";
import { UUID } from "./roles.mjs";
import { MOST, colourOf, goodEmail, goodPhone } from "../public/_frame/v1/client-card-model.js";
import { groundOf } from "../public/_frame/v1/company-logo.js";
import { LOGO } from "../public/_frame/v1/company-model.js";

export const CARD_SCHEMA = "oiksys.client-card.v1";
const CONTACT = ["name", "role", "phone", "email"];
const version = value => Number.isInteger(value) && value >= 0 && value < 2 ** 31 ? value : invalid();
const wrong = field => fail(400, "invalid_request", { field });
/** One line that people read, or null when there is nothing in it. */
function line(given, field, good = () => true) {
  if (given === null || typeof given === "string" && !given.trim()) return null;
  let text;
  try { text = written(given, MOST[field], ""); } catch { wrong(field); }
  return good(text) ? text : wrong(field);
}
/** What was sent as the logo: none, the one there is by its identifier, or a new one, drawn again here from its pixels. */
function logoOf(given) {
  if (given === null) return { id: null };
  if (typeof given?.id === "string" && UUID.test(given.id)) { exactly(given, ["id"]); return { id: given.id.toLowerCase() }; }
  exactly(given, ["png"]);
  const drawn = typeof given.png === "string" ? pixelPng(given.png, LOGO) : null;
  if (!drawn) fail(400, "picture_invalid", { field: "logo" });
  return { id: randomUUID(), png: drawn.bytes, width: drawn.width, height: drawn.height, on: groundOf({ data: drawn.pixels }) };
}

export class ClientCards {
  /** `context`: the ContextStore, for the permissions, the clock and the names of people. */
  constructor(context) { this.db = context.db; this.permissions = context.permissions; this.context = context; }

  /** `viewer`: { identity, planeKnown }. A client that is hidden, archived or unknown is the same refusal. */
  async seen(tx, { identity, planeKnown }, clientId) {
    const client = (await seenClients(this.permissions, identity, planeKnown, tx)).find(one => one.id === clientId) ?? fail(404, "not_found");
    return { id: client.id, name: client.name };
  }
  async mayWrite(tx, person, clientId) {
    for (const action of ["leer", "editar"]) if ((await this.permissions.check(person, "context", action, clientId, tx)).permitido !== true) return false;
    return true;
  }

  async card(tx, clientId) {
    const [row] = await tx.query(`SELECT version, line, person, at, ${LOOK} FROM oiksys_client_cards WHERE client_id = $1`, [clientId]);
    const who = await this.context.people(tx, [row?.person]);
    return { version: row?.version ?? 0, line: row?.line ?? null, ...lookOf(clientId, row), changed: row ? { by: who(row.person), at: iso(row.at) } : null };
  }
  async contacts(tx, clientId, id = null) {
    const rows = await tx.query(`SELECT * FROM oiksys_client_contacts WHERE client_id = $1${id ? " AND id = $2" : ""} ORDER BY created_at, id`, id ? [clientId, id] : [clientId]);
    const who = await this.context.people(tx, rows.map(row => row.person));
    return rows.map(row => ({ id: row.id, version: row.version, ...Object.fromEntries(CONTACT.map(key => [key, row[key]])), changed: { by: who(row.person), at: iso(row.at) } }));
  }

  /** The portal directory only. Keep contacts out of the catalogue capability that tools and agents can call. */
  async directory(identity, planeKnown) {
    return this.permissions.snapshot(async tx => {
      const clients = await seenClients(this.permissions, identity, planeKnown, tx);
      const contacts = await tx.query(`SELECT client_id, name, role, phone, email FROM oiksys_client_contacts
        WHERE client_id = ANY($1) ORDER BY client_id, created_at, id`, [clients.map(one => one.id)]);
      const [person] = await this.permissions.amongAll([identity.id], tx);
      const may_write = clients.filter(({ id }) => person?.may("context", "leer", id) && person.may("context", "editar", id)).map(one => one.id);
      return { schema_version: "oiksys.my-contacts.v1", contacts, may_write };
    });
  }

  /** In the registry's transaction. Without the same access as a card edit, neither the client nor its line is kept. */
  async firstLine(tx, viewer, id, at, given) {
    const text = line(given, "line");
    if (!text) return;
    await this.seen(tx, viewer, id);
    if (!await this.mayWrite(tx, viewer.identity.id, id)) fail(403, "forbidden");
    await this.keepCard(tx, viewer.identity.id, at, id, { version: 0, line: text, colour: null, logo: { id: null } });
  }

  async page(viewer, clientId) {
    return this.permissions.snapshot(async tx => {
      const client = await this.seen(tx, viewer, clientId);
      return { schema_version: CARD_SCHEMA, client, may_write: await this.mayWrite(tx, viewer.identity.id, clientId),
        card: await this.card(tx, clientId), contacts: await this.contacts(tx, clientId) };
    });
  }
  async logo(viewer, clientId, id) {
    return this.permissions.snapshot(async tx => {
      await this.seen(tx, viewer, clientId);
      const [row] = UUID.test(id) ? await tx.query("SELECT logo FROM oiksys_client_cards WHERE client_id = $1 AND logo_id = $2", [clientId, id]) : [];
      return Buffer.from(row?.logo ?? fail(404, "not_found"));
    });
  }
  /** What the agent of somebody who may read what is known of the client gets with it. The caller has asked for the permission. */
  async forAgent(tx, clientId) {
    return { line: (await this.card(tx, clientId)).line, contacts: (await this.contacts(tx, clientId)).map(({ changed, ...contact }) => contact) };
  }

  /** Asked before a picture is drawn, which costs: whoever may not write it is refused first. The write asks again under the lock. */
  async allowed(viewer, clientId) {
    return this.db.tx(async tx => {
      await this.seen(tx, viewer, clientId);
      if (!await this.mayWrite(tx, viewer.identity.id, clientId)) fail(403, "forbidden");
    });
  }

  // The writes take the lock of the permissions and ask again under it who the person is, so what was allowed when one began is still allowed when it is
  // written. Two of them on one client go one after the other, also when there is no row yet.
  async write(viewer, authorized, clientId, work) {
    return this.db.tx(async tx => {
      await this.permissions.lock(tx);
      if (!await authorized(tx)) fail(403, "forbidden");
      await this.seen(tx, viewer, clientId);
      if (!await this.mayWrite(tx, viewer.identity.id, clientId)) fail(403, "forbidden");
      return { schema_version: CARD_SCHEMA, ...await work(tx, viewer.identity.id, this.context.now()) };
    });
  }
  /** The same words again are the save whose answer was lost, or a save of nothing: nothing is written, whatever version comes. */
  async keepCard(tx, person, at, clientId, given) {
    const [last] = await tx.query("SELECT * FROM oiksys_client_cards WHERE client_id = $1", [clientId]), { logo } = given;
    const sameLogo = logo.png ? Boolean(last?.logo) && logo.png.equals(last.logo) : logo.id === (last?.logo_id ?? null);
    if (given.line === (last?.line ?? null) && given.colour === (last?.colour ?? null) && sameLogo) return;
    if ((last?.version ?? 0) !== given.version) fail(409, "version_conflict", { version: last?.version ?? 0 });
    // The logo of before, or of another client, is no logo of this one.
    if (!sameLogo && logo.id && !logo.png) wrong("logo");
    const kept = sameLogo ? [last?.logo_id, last?.logo, last?.logo_width, last?.logo_height, last?.logo_on] : [logo.id, logo.png, logo.width, logo.height, logo.on];
    await tx.run(`INSERT INTO oiksys_client_cards (client_id, version, line, colour, logo_id, logo, logo_width, logo_height, logo_on, person, at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (client_id) DO UPDATE SET version = excluded.version, line = excluded.line, colour = excluded.colour,
        logo_id = excluded.logo_id, logo = excluded.logo, logo_width = excluded.logo_width, logo_height = excluded.logo_height, logo_on = excluded.logo_on, person = excluded.person, at = excluded.at`,
      [clientId, given.version + 1, given.line, given.colour, ...kept.map(value => value ?? null), person, at]);
  }
  async keepContact(tx, person, at, clientId, id, given) {
    const [last] = await this.contacts(tx, clientId, id), words = CONTACT.map(key => given[key]);
    if (last && CONTACT.every(key => last[key] === given[key])) return;
    if (last && last.version !== given.version) fail(409, "version_conflict", { version: last.version });
    if (last) { await tx.run("UPDATE oiksys_client_contacts SET version = version + 1, name = $2, role = $3, phone = $4, email = $5, person = $6, at = $7 WHERE id = $1", [id, ...words, person, at]); return; }
    // Removed, of another client, or never written: only a new one starts here, and what was removed does not come back.
    if (given.version !== 0 || (await tx.query("SELECT 1 FROM oiksys_client_contacts_removed WHERE id = $1", [id])).length
      || !await tx.run(`INSERT INTO oiksys_client_contacts (id, client_id, version, name, role, phone, email, created_at, person, at)
        VALUES ($1, $2, 1, $3, $4, $5, $6, $8, $7, $8) ON CONFLICT DO NOTHING`, [id, clientId, ...words, person, at])) fail(404, "not_found");
  }
  async removeContact(tx, clientId, id, seen) {
    const [last] = await this.contacts(tx, clientId, id);
    if (!last) fail(404, "not_found");
    if (last.version !== seen) fail(409, "version_conflict", { version: last.version });
    await tx.run("DELETE FROM oiksys_client_contacts WHERE id = $1", [id]);
    await tx.run("INSERT INTO oiksys_client_contacts_removed VALUES ($1)", [id]);
  }
}

const ROUTE = /^\/api\/bff\/v1\/clients\/([^/]+)\/(?:card|sharing|contacts\/([^/]+)|logo\/([^/]+)\.png)$/;
export const cardRoute = path => ROUTE.test(path);
/** What the body of a write may weigh: the largest logo in base64, and the words. */
export const CARD_BODY = Math.ceil(LOGO.bytes / 3) * 4 + 4096;

/** As handleContext: the caller has checked the session, and `Origin` and CSRF in a write. It gives `{ image }` for a logo. */
export async function handleCard(cards, { path, search, method, body, identity, planeKnown, authorized }) {
  const [, clientId, contact, logo] = ROUTE.exec(path), viewer = { identity, planeKnown };
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  if (!(contact ? ["PUT", "DELETE"] : logo ? ["GET"] : ["GET", "PUT"]).includes(method)) fail(405, "method_not_allowed");
  if (!contact && path.endsWith("/sharing")) return sharing(cards, viewer, clientId, method === "GET" ? undefined : await body() ?? invalid(), authorized);
  if (logo) return { image: await cards.logo(viewer, clientId, logo) };
  if (method === "GET") return cards.page(viewer, clientId);
  if (contact && !UUID.test(contact)) invalid();
  const given = await body(), id = contact?.toLowerCase();
  exactly(given, method === "DELETE" ? ["version"] : ["version", ...(contact ? CONTACT : ["line", "colour", "logo"])]);
  const seen = version(given.version);
  if (method === "DELETE") return cards.write(viewer, authorized, clientId, async tx => { await cards.removeContact(tx, clientId, id, seen); return { removed: id }; });
  if (contact) {
    const words = { version: seen, name: line(given.name, "name") ?? wrong("name"), role: line(given.role, "role"), phone: line(given.phone, "phone", goodPhone), email: line(given.email, "email", goodEmail) };
    return cards.write(viewer, authorized, clientId, async (tx, person, at) => { await cards.keepContact(tx, person, at, clientId, id, words); return { contact: (await cards.contacts(tx, clientId, id))[0] }; });
  }
  const card = { version: seen, line: line(given.line, "line"), colour: given.colour === null ? null : colourOf(given.colour) ?? wrong("colour") };
  if (typeof given.logo?.png === "string") await cards.allowed(viewer, clientId);
  card.logo = await drawInTurn(identity.id, () => logoOf(given.logo));
  return cards.write(viewer, authorized, clientId, async (tx, person, at) => { await cards.keepCard(tx, person, at, clientId, card); return { card: await cards.card(tx, clientId) }; });
}
