// What the clients of the invented agency look like, who to talk to there, and the faces of its people. The pictures are in `agency/`.
// The company to look at has it from its first week. An agency that is installed gets it with one command, run in its server, that may be repeated:
//   node test-support/agency-look.mjs | docker exec -i oiksys-portal-1 node --input-type=module -
// It fills only what is empty, all of it or nothing. What somebody wrote, changed or removed stays as they left it. This file is also what runs there, so it
// imports nothing of the repository at the top.
const contact = (id, name, role, phone, email) => ({ id: `a9e0c1a0-0000-4000-8000-0000000000${id}`, name, role, phone, email });
export const CLIENTS = [
  { name: "Obrador Lumbre", line: "Panadería con tres tiendas", colour: "#b23c14", logo: "obrador-lumbre", contacts: [
    contact("01", "Inés Lumbre", "La dueña", "600 000 000", "ines@obradorlumbre.example"), contact("02", "Pau Rey", "La tienda de la calle Real", "600 000 001", "pau@obradorlumbre.example")] },
  { name: "Cocinas Brizal", line: "Cocinas a medida", colour: "#c23a26", logo: "cocinas-brizal", contacts: [contact("03", "Julia Brizal", "Gerencia", "600 000 002", "julia@cocinasbrizal.example")] },
  { name: "Autoescuela Timón", line: "Autoescuela con dos centros", colour: "#0b6e52", logo: "autoescuela-timon", contacts: [contact("04", "Sergio Calvo", "Lleva los horarios", "600 000 003", null)] },
  { name: "Librería Papel de Río", line: "Librería de barrio", colour: "#1c4a86", logo: "libreria-papel-de-rio", contacts: [] },
  // No logo, and a colour on which white letters cannot be read.
  { name: "Café de la Plazuela", line: "Café con terraza", colour: "#f2b705", logo: null, contacts: [contact("05", "Pilar Soler", "La encargada", null, "pilar@cafedelaplazuela.example")] },
];
export const FACES = { "Marta Roble": "marta-gil", "Luis Pardo": "luis-pardo", "Luis Lino": "luis-pardo", "Nora Vidal": "nora-vidal", "Bea Soto": "bea-soto" };
const WRITER = "Marta Roble";

/**
 * `portal`: the folder `src/` of the portal, as a URL. `config`: { matrix, ownerIds, membershipMode }. `pictures`: each file in base64, by its name.
 * It writes by the same functions as the pages, with their checks. It gives one line for each client and each face, without anything of a contact.
 */
export async function giveLook({ db, config, portal, pictures }) {
  const from = async (file) => import(new URL(file, portal).href);
  const [{ SettingsStore }, { RoleStore }, { Membership }, { PermissionsStore }, { ContextStore }, { ClientCards, handleCard }, { handlePhoto }] = await Promise.all(
    ["admin-settings.mjs", "roles.mjs", "membership.mjs", "permissions.mjs", "context.mjs", "client-card.mjs", "photos.mjs"].map(from));
  return db.tx(async (tx) => {
    const roles = new RoleStore(tx, config.matrix, config.ownerIds, Date.now, new SettingsStore(tx, config.matrix));
    roles.membership = new Membership(tx, config.membershipMode);
    const permissions = new PermissionsStore(tx, config.matrix, roles), cards = new ClientCards(new ContextStore(tx, permissions)), said = [];
    // Nobody changes a permission or takes somebody out while this is written.
    await permissions.lock(tx);
    const only = async (table, key, name) => { const rows = await tx.query(`SELECT ${key} AS id FROM ${table} WHERE name = $1`, [name]); return rows.length === 1 ? rows[0].id : null; };
    const as = (id) => ({ identity: { id, is_guest: false, projects: [] }, planeKnown: false, search: "", method: "PUT", authorized: async () => true });
    const writer = await only("identities", "user_id", WRITER);
    if (!writer) throw new Error(`There is no ${WRITER}, or more than one`);
    const every = CLIENTS.flatMap((one) => one.contacts.map(({ id }) => id));
    const known = new Set((await tx.query("SELECT id FROM oiksys_client_contacts WHERE id = ANY($1) UNION SELECT id FROM oiksys_client_contacts_removed WHERE id = ANY($1)", [every])).map(({ id }) => id));
    for (const { name, line, colour, logo, contacts } of CLIENTS) {
      const client = await only("oiksys_clients", "id", name), path = `/api/bff/v1/clients/${client}/`;
      if (!client) { said.push(`${name}: not found`); continue; }
      const fresh = !(await tx.query("SELECT 1 FROM oiksys_client_cards WHERE client_id = $1", [client])).length, missing = contacts.filter(({ id }) => !known.has(id));
      if (fresh) await handleCard(cards, { ...as(writer), path: path + "card", body: async () => ({ version: 0, line, colour, logo: logo && { png: pictures[logo] } }) });
      for (const { id, ...words } of missing) await handleCard(cards, { ...as(writer), path: path + "contacts/" + id, body: async () => ({ version: 0, ...words }) });
      said.push(`${name}: ${fresh ? "logo, colour and line put" : "already there"}, ${missing.length} contacts put`);
    }
    // A photo that somebody took away leaves no mark, and a second time would bring it back. The contacts do leave one, so they say whether this is the first time.
    for (const [name, file] of Object.entries(known.size ? {} : FACES)) {
      const person = await only("identities", "user_id", name);
      if (!person || (await tx.query("SELECT 1 FROM oiksys_photos WHERE user_id = $1", [person])).length) continue;
      await handlePhoto({ db: tx, permissions, now: Date.now }, { ...as(person), path: "/api/bff/v1/my-photo", body: async () => ({ png: pictures[file] }) });
      said.push(`${name}: face put`);
    }
    return said;
  });
}

/** The pictures of `agency/`, by their name. */
export async function agencyPictures() {
  const { readFile } = await import("node:fs/promises"), names = [...new Set([...CLIENTS.map(({ logo }) => logo), ...Object.values(FACES)])].filter(Boolean);
  return Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readFile(new URL(`agency/${name}.png`, import.meta.url), "base64")])));
}

/** In the container of the portal, from the folder it runs in. */
export async function install(pictures) {
  const { pathToFileURL } = await import("node:url"), portal = pathToFileURL(process.cwd() + "/src/");
  const [{ loadConfig }, { connect, ready }] = await Promise.all(["config.mjs", "db.mjs"].map((file) => import(new URL(file, portal).href)));
  const config = await loadConfig(), db = connect(config.database);
  try {
    if (!await ready(db)) throw new Error("The database is not that of this version");
    for (const line of await giveLook({ db, config, portal, pictures })) console.log(line);
  } catch (error) { console.error("Nothing was written:", error.message); process.exitCode = 1; } finally { await db.close(); }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const { readFile } = await import("node:fs/promises");
  process.stdout.write(`${await readFile(import.meta.filename, "utf8")}\nawait install(${JSON.stringify(await agencyPictures())});\n`);
}
