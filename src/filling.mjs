// The clients and the people of a company, from the two lists that whoever installs writes (docs/contracts/oiksys-lists-v1.md). It first says what
// would happen, line by line. The yes is for exactly that: it comes back with the mark of what was shown, and if anything of it is no longer so,
// nothing is kept. What is already there is never touched. Nobody is written to: that is asked for apart, also here.
import { createHash, randomUUID } from "node:crypto";
import { legible, holdsAddress } from "./characters.mjs";
import { ClientCards } from "./client-card.mjs";
import { ClientRegistry, allowedClients } from "./clients.mjs";
import { ContextStore } from "./context.mjs";
import { SERVICES } from "./installation.mjs";
import { EMAIL, Invitations } from "./invitations.mjs";
import { readList } from "./list-file.mjs";
import { sameLook } from "./same-look.mjs";
import { BETWEEN, COLUMNS, EVERYONE, ROLE_WORDS } from "./filling.es.mjs";
import { MOST, goodEmail, goodPhone } from "../public/_frame/v1/client-card-model.js";

/** Who the record says that did it: whoever has the server, from a list. */
export const LISTED = "bff:list";
const NEEDED = { clients: ["name"], people: ["name", "email", "role"] }, NAME = { clients: 200, people: 150 };
const yes = async () => true;
/** Two names that somebody would take for the same one: also with another hyphen, dot or comma. */
const look = (name) => { const seen = sameLook(name); return seen.replace(/[^\p{L}\p{N}]/gu, "") || seen; };
const goodName = (name, most) => name.length <= most && legible(name) && !holdsAddress(name);
/** As the browser shows it in Plane, or only its identifier: the workspace it is in (its origin and its name), and the project. */
const PROJECT = /^(?:(https:\/\/[^\s/?#@\\]+)(\/[\w-]{1,80})\/projects\/)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:[/?#]\S*)?$/i;
function projectOf(address) {
  const [, origin, space, id] = PROJECT.exec(address) ?? [], place = origin && URL.canParse(origin) ? new URL(origin).origin + space : null;
  return id && (place || !origin) ? { project: id.toLowerCase(), place } : { project: null, place: null };
}
const digits = (phone) => (phone ?? "").replace(/[^0-9+]/g, "");
const sameContact = (a, b) => a.name === b.name && digits(a.phone) === digits(b.phone) && (a.email ?? "").toLowerCase() === (b.email ?? "").toLowerCase();
const markOf = (what) => createHash("sha256").update(JSON.stringify(what)).digest("hex");

export class Filling {
  /** `firstAdmin`: the address of the first owner, which only the installer knows until they come in. */
  constructor({ db, roles, permissions, gateway, issuer, outbox = false, firstAdmin = null, now = Date.now }) {
    Object.assign(this, { db, roles, permissions, gateway, issuer, outbox, firstAdmin, now });
  }
  invitations(db) { return new Invitations({ db, gateway: this.gateway, roles: this.roles, issuer: this.issuer, now: this.now }); }

  /** `owners`: of which client each project of Plane is, for ever. `granted`: what the agents of the company have by its name. `holders`: who has a project by itself. */
  clients(rows, registry, contacts, { owners, granted, holders }, wrong) {
    const plan = [], seen = new Map(), projects = new Map();
    let workspace = null;
    for (const { line, values: { name, contact, phone, email, project: address } } of rows) {
      const before = wrong.length, bad = (code, word, more) => wrong.push({ list: "clients", line, code, word, ...more });
      const { project, place } = projectOf(address), owner = registry.find((one) => one.id === owners.get(project));
      if (address && !project) bad("project", address);
      else if (projects.has(project)) bad("project_twice", address, { of: projects.get(project) });
      else if (project) projects.set(project, line);
      // A company has one workspace of one Plane: with the project of another one the link would lead nowhere, and it is for ever.
      if (place) workspace ??= { place, line };
      if (place && place !== workspace.place) bad("project_place", place, { of: workspace.line, other: workspace.place });
      if (!name) bad("name_missing");
      else if (!goodName(name, NAME.clients)) bad("name", name);
      else {
        const first = seen.get(look(name)), near = registry.filter((one) => look(one.name) === look(name)), taken = !owner && near.length > 0 && !near.some((one) => one.name === name);
        if (first) bad(first.name === name ? "twice" : "twice_looks", name, { of: first.line, other: first.name });
        else if (taken) bad("looks", name, { other: near[0].name });
        // One that is there with that name goes on: it is `scope` that says that it cannot be written in the line of a person.
        else if (name.includes(BETWEEN) && !owner && !near.length) bad("name_between", name);
        if (!first) seen.set(look(name), { line, name, taken, project, owner });
      }
      if ((phone || email) && !contact) bad("contact_missing");
      if (contact && (contact.length > MOST.name || !legible(contact))) bad("name", contact);
      if (phone && !goodPhone(phone)) bad(/^\d[.,]\d+E\+?\d+$/i.test(phone) ? "phone_number" : "phone", phone);
      if (email && !goodEmail(email)) bad("email", email);
      const same = owner ? [owner] : registry.filter((one) => one.name === name);
      // The registry would refuse it: an agent would get a client that nobody has given it.
      if (project && !same.length && granted.has(project)) bad("project_agent", address);
      if (wrong.length > before) continue;
      const given = contact ? { name: contact, phone: phone || null, email: email || null } : null;
      plan.push({ line, name, contact: given, ...(project ? { project, address: place ? `${place}/projects/${project}` : project, ...(!same.length && holders.has(project) ? { holders: holders.get(project) } : {}) } : {}), there: same.length ? { ids: same.map((one) => one.id), archived: same.every((one) => one.state !== "active"),
        differs: Boolean(given) && !contacts.some((one) => same.some(({ id }) => id === one.client_id) && sameContact(one, given)),
        ...(owner && owner.name !== name ? { renamed: owner.name } : {}), ...(project && !owner ? { unlinked: true } : {}) } : null });
    }
    // Also the ones of a line that has something else wrong: whoever corrects it is not told that nobody has that client.
    return { plan, listed: [...seen.values()].filter((one) => !one.taken) };
  }

  /**
   * Which clients the words of a person are: `"*"`, or for each one its identifier, or the line of the one that comes in the list. **The line of the list
   * with that name says which client it is,** by its project of Plane if it has one: another client of OikSys can have that same name. Only a name that is
   * in no line is looked for among the ones that are there.
   */
  scope(text, registry, listed, bad) {
    const words = [...new Set(text.split(BETWEEN).map((word) => word.trim()).filter(Boolean))], found = [];
    if (words.length === 1 && look(words[0]) === EVERYONE) {
      const called = [...registry, ...listed].find((one) => look(one.name) === EVERYONE);
      if (!called) return "*";
      bad("client_everyone", called.name);
      return [];
    }
    // «Pan | Vino» is one client here and two words there: nobody gets «Pan» and «Vino» in its place.
    const parts = (name) => name.split(BETWEEN).map((word) => word.trim()).filter(Boolean).map(look), run = (some) => `|${some.join("|")}|`;
    const between = words.length && [...registry.filter((one) => one.state === "active"), ...listed].find(({ name }) => name.includes(BETWEEN) && parts(name).length && run(words.map(look)).includes(run(parts(name))));
    if (between) {
      bad("client_between", between.name);
      return [];
    }
    for (const word of words) {
      const same = registry.filter((one) => one.name === word), active = same.filter((one) => one.state === "active"), own = listed.find((one) => one.name === word), near = !own && listed.find((one) => look(one.name) === look(word));
      if (own?.owner) {
        if (own.owner.state !== "active") bad("client_archived", word, own.owner.name === word ? {} : { other: own.owner.name });
        else found.push({ id: own.owner.id, name: own.owner.name, line: own.line });
      } else if (own?.project && same.length) bad("client_unlinked", word, { of: own.line });
      else if (active.length && near && near.owner?.id !== active[0].id) bad("client_looks", word, { of: near.line, other: near.name });
      else if (active.length > 1) bad("client_twice", word);
      else if (active.length) found.push({ id: active[0].id, name: word, ...(listed.length && !own ? { unlisted: true } : {}) });
      else if (same.length) bad("client_archived", word);
      else if (own) found.push({ line: own.line, name: word });
      else bad("client", word, { other: [...registry, ...listed].find((one) => look(one.name) === look(word))?.name });
    }
    return found.filter((one, at) => !one.id || found.findIndex(({ id }) => id === one.id) === at);
  }

  /**
   * Who has in their permissions a project of Plane that is of no client yet, `{ people, roles }` for each one. With the link it is that client, which each of
   * them opens or not by the clients that they have: somebody who is there can get less or more by it.
   */
  async holders(tx) {
    const names = new Map((await tx.query("SELECT i.user_id, i.name FROM identities i JOIN oiksys_users u ON u.id=i.user_id AND u.status='active'")).map((row) => [row.user_id, row.name])), found = new Map();
    const add = (kind, tree, called) => {
      for (const [id, apps] of Object.entries(tree)) for (const one of new Set(Object.values(apps).flatMap((actions) => Object.values(actions)).filter(Array.isArray).flat().map((entry) => entry.toLowerCase()))) {
        if (!called(id)) continue;
        if (!found.has(one)) found.set(one, { people: [], roles: [] });
        found.get(one)[kind].push(called(id));
      }
    };
    add("people", await this.permissions.exceptions(tx), (id) => names.get(id));
    add("roles", await this.permissions.templates(tx), (id) => this.roles.matrix.roles.find((role) => role.id === id)?.label);
    for (const one of found.values()) for (const kind of ["people", "roles"]) one[kind].sort((a, b) => a.localeCompare(b, "es"));
    return found;
  }

  /** What somebody who is already there has now, in the words of the list. */
  async person(tx, id, registry) {
    const [row] = await tx.query("SELECT i.name, u.status FROM oiksys_users u LEFT JOIN identities i ON i.user_id=u.id WHERE u.id=$1", [id]);
    const guest = await this.roles.membership.resolve(id, null, tx) === true, { role, is_owner: owner } = await this.roles.effective({ id, is_guest: guest }, tx);
    const { todos, clientes } = allowedClients((await this.permissions.person(id, tx))?.permisos.clientes?.leer, registry.map((one) => ({ ...one, plane_history: [] })));
    return { id, name: row?.name ?? "", out: row?.status === "disabled", role, owner, scope: todos ? "*" : clientes };
  }

  async people(tx, rows, registry, listed, wrong) {
    const allowed = ["member", ...(SERVICES.plane ? [] : ["client"])], admins = await this.roles.adminRoles(tx), templates = await this.permissions.templates(tx, "member");
    const roles = this.roles.matrix.roles.filter((role) => allowed.includes(role.id) && !admins.includes(role.id)), byRole = templates.member?.clientes?.leer;
    const roleOf = (word) => roles.find((role) => [role.label, ...ROLE_WORDS[role.id]].some((name) => look(name) === look(word)))?.id;
    // The last invitation of each address says how that person is. Whoever has signed in may use another one.
    const invited = new Map((await tx.query(`SELECT DISTINCT ON (lower(email)) lower(email) AS email, user_id, state FROM invitations
      ORDER BY lower(email), created DESC, id`)).map((row) => [row.email, row])), linked = new Map((await tx.query("SELECT lower(email) AS email, user_id FROM oiksys_identities WHERE email IS NOT NULL")).map((row) => [row.email, row.user_id]));
    const names = (await tx.query(`SELECT i.name, coalesce((SELECT max(o.email) FROM oiksys_identities o WHERE o.user_id=i.user_id),
      (SELECT max(v.email) FROM invitations v WHERE v.user_id=i.user_id)) AS email FROM identities i JOIN oiksys_users u ON u.id=i.user_id AND u.status='active' ORDER BY i.user_id`)), plan = [], seen = new Map();
    for (const { line, values: { name, email: written, role: word, clients } } of rows) {
      const before = wrong.length, bad = (code, given, more) => wrong.push({ list: "people", line, code, word: given, ...more }), email = written.toLowerCase();
      if (!name) bad("name_missing"); else if (!goodName(name, NAME.people)) bad("name", name);
      if (!email) bad("email_missing");
      else if (email.length > 254 || !EMAIL.test(email)) bad("email", written);
      else if (seen.has(email)) bad("twice", email, { of: seen.get(email).line });
      const role = roleOf(word);
      if (!word) bad("role_missing"); else if (!role) bad("role", word);
      const scope = this.scope(clients, registry, listed, bad);
      if (role === "client" && clients) bad("guest_clients");
      if (email && !seen.has(email)) seen.set(email, { line, name });
      if (wrong.length > before) continue;
      const last = invited.get(email), again = last?.state === "cancelled", id = linked.get(email) ?? (email === this.firstAdmin?.toLowerCase() ? [...this.roles.owners][0] : again ? null : last?.user_id), now = id ? await this.person(tx, id, registry) : null;
      const others = now ? [] : [...names, ...[...seen].filter(([, one]) => one.line !== line).map(([mail, one]) => ({ name: one.name, email: mail }))].filter((one) => one.name && look(one.name) === look(name));
      plan.push({ line, name, email, role, scope, ...(role === "member" && !clients ? { byRole: byRole === "*" ? "*" : registry.filter((one) => byRole?.includes(one.id)).map((one) => one.name) } : {}),
        ...(again && !now ? { again } : {}), ...(others.length ? { sameName: others.map((one) => one.email ?? "") } : {}),
        there: now && { ...now, state: linked.has(email) ? "in" : last?.state ?? "in" } });
    }
    return plan;
  }

  /** What the lists would do now. `lists`: the bytes of each one that there is. */
  async plan(tx, lists) {
    const wrong = [], read = (list) => {
      if (!lists[list]) return [];
      const { rows, wrong: found } = readList(lists[list], COLUMNS[list], NEEDED[list]);
      wrong.push(...found.map((one) => ({ list, ...one })));
      return rows;
    };
    const registry = await tx.query("SELECT id, name, state FROM oiksys_clients ORDER BY id"), contacts = await tx.query("SELECT client_id, name, phone, email FROM oiksys_client_contacts ORDER BY created_at, id");
    const owners = new Map((await tx.query("SELECT project_id::text AS project, client_id FROM oiksys_plane_owners")).map((one) => [one.project, one.client_id]));
    const granted = new Set((await tx.query("SELECT DISTINCT jsonb_array_elements_text(lower(clients)::jsonb) AS one FROM agent_grants WHERE jsonb_typeof(clients::jsonb)='array'")).map((row) => row.one));
    const { plan: clients, listed } = this.clients(read("clients"), registry, contacts, { owners, granted, holders: await this.holders(tx) }, wrong), people = await this.people(tx, read("people"), registry, listed, wrong);
    const known = new Map(registry.map((one) => [one.id, one])), twin = ({ name }) => registry.filter((one) => one.name === name).length > 1;
    for (const { scope, there } of people) {
      if (there && there.scope !== "*") there.scope = there.scope.map((id) => ({ id, name: known.get(id).name, ...(known.get(id).state === "active" ? {} : { archived: true }) }));
      // Another client has that very name: the name alone does not say which one it is.
      for (const one of [scope, there?.scope ?? []].filter(Array.isArray).flat()) if (one.id && twin(one)) one.twin = true;
    }
    // Everything that their role gives to whoever is new, and not only the clients: the yes is for that too, and the mark is of all this.
    const gives = people.some((one) => !one.there && one.role === "member") ? Object.entries((await this.permissions.templates(tx, "member")).member).flatMap(([app, actions]) => Object.entries(actions).map(([action, scope]) => JSON.stringify([app, action, scope]))).sort() : [];
    return { given: Object.keys(COLUMNS).filter((list) => lists[list]), clients, people, gives, wrong };
  }
  async check(lists) {
    const plan = await this.permissions.snapshot((tx) => this.plan(tx, lists));
    return { plan, mark: markOf(plan) };
  }

  /** `mark`: the one of what somebody has read and said yes to. All of it is kept, or nothing. */
  async load(lists, mark) {
    return this.db.tx(async (tx) => {
      // The lock of every change of people, roles and permissions: nothing moves from here until it is all kept.
      await this.permissions.lock(tx);
      const plan = await this.plan(tx, lists), at = this.now(), created = new Map();
      if (plan.wrong.length || markOf(plan) !== mark) return { plan, saved: false };
      const clients = plan.clients.filter((one) => !one.there), people = plan.people.filter((one) => !one.there);
      const registry = new ClientRegistry(tx, this.now, this.outbox, this.permissions), cards = new ClientCards(new ContextStore(tx, this.permissions, this.now)), invitations = this.invitations(tx);
      for (const { line, name, contact, project } of clients) {
        const { id } = await registry.create(LISTED, { name, ...(project ? { plane_project_id: project } : {}) }, yes);
        created.set(line, id);
        if (contact) await cards.keepContact(tx, LISTED, at, id, randomUUID(), { version: 0, role: null, ...contact });
      }
      for (const { name, email, role, scope } of people) {
        const { user_id } = await invitations.create({ id: LISTED }, { nombre: name, correo: email, role }, yes, { later: true });
        // As their page does in Administración. With no clients in the list they have what their role gives, and nothing is written.
        if (scope.length) await this.permissions.write(tx, LISTED, [{ kind: "persona", subject: user_id, app: "clientes", action: "leer",
          clients: scope === "*" ? scope : scope.map((one) => one.id ?? created.get(one.line)).sort() }], {}, {}, []);
      }
      if (clients.length || people.length) await tx.run("INSERT INTO oiksys_list_loads (at, actor, clients, people) VALUES ($1, $2, $3, $4)", [at, LISTED, clients.length, people.length]);
      return { plan, saved: true };
    });
  }

  /** Who is there and has not been written to: all of them, or the one of that address. */
  async waiting(email = null, handle = this.db) {
    return handle.query(`SELECT v.id, v.name, v.email FROM invitations v JOIN oiksys_users u ON u.id=v.user_id
      WHERE v.state='prepared' AND u.status='active' AND ($1::text IS NULL OR lower(v.email)=lower($1)) ORDER BY v.created, lower(v.email)`, [email]);
  }
  /**
   * The first mail of those that somebody has read (`ids`) and who are still waiting for it at this moment: whoever was taken away in between gets nothing, and neither
   * does whoever came later. What is cut half way goes on in the portal, which sends what is pending.
   */
  async invite(ids) {
    const invitations = this.invitations(this.db);
    const rows = await this.db.tx(async (tx) => {
      await this.permissions.lock(tx);
      const now = (await this.waiting(null, tx)).filter((row) => ids.includes(row.id));
      for (const { id } of now) await invitations.release(tx, { id: LISTED }, id);
      return now;
    });
    for (const { id } of rows) await invitations.process(id, { due: true });
    const states = new Map((await this.db.query("SELECT id, state FROM invitations WHERE id = ANY($1)", [rows.map((row) => row.id)])).map((row) => [row.id, row.state]));
    return rows.map((row) => ({ ...row, state: states.get(row.id) }));
  }
}
