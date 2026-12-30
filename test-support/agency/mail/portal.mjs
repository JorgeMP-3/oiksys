// Runs in the portal of the invented agency, after Buzón is installed (test-support/agency-mail.sh). Marta gives each person their own mailbox in Buzón,
// and the full menu gets «Correo», where the key is. All of it or nothing. What somebody gave, took away or changed by hand stays as they left it.
//   … | docker exec -i oiksys-portal-1 node --input-type=module - 'https://the.page:8485/'
import { pathToFileURL } from "node:url";
const PEOPLE = ["Marta Roble", "Jorge", "Luis Pardo", "Nora Vidal", "Bea Soto"], NAME = "Correo", page = process.argv.at(-1);
// To read their mail with their agent, and to answer. The last one is of the connector: their agent prepares, and they decide in Inicio.
const GIVE = [["mail", "leer", "Buzón, leer"], ["mail", "responder", "Buzón, responder"], ["mcp", "editar", "Agentes, preparar cambios"]];
const portal = pathToFileURL(process.cwd() + "/src/"), from = async (...files) => Object.assign({}, ...await Promise.all(files.map((file) => import(new URL(file, portal).href))));
const { loadConfig, connect, ready, SettingsStore, RoleStore, Membership, PermissionsStore, COMPANY, handleDepartures } =
  await from("config.mjs", "db.mjs", "admin-settings.mjs", "roles.mjs", "membership.mjs", "permissions.mjs", "installation.mjs", "departures.mjs");
const config = await loadConfig(), db = connect(config.database);
try {
  if (COMPANY !== "Agencia Tejado") throw Error("this is not the invented agency");
  if (!await ready(db)) throw Error("the database is not that of this version");
  const said = await db.tx(async (tx) => {
    const roles = new RoleStore(tx, config.matrix, config.ownerIds, Date.now, new SettingsStore(tx, config.matrix)), lines = [], changes = [];
    roles.membership = new Membership(tx, config.membershipMode);
    const permissions = new PermissionsStore(tx, config.matrix, roles), ids = {};
    await permissions.lock(tx);
    for (const name of PEOPLE) {
      const rows = await tx.query("SELECT user_id AS id FROM identities WHERE name=$1 FOR SHARE", [name]);
      if (rows.length === 1) ids[name] = rows[0].id; else lines.push(`${name}: ${rows.length ? "there are several" : "has no account yet"}, nothing given`);
    }
    const actor = { id: ids[PEOPLE[0]], ...await roles.effective({ id: ids[PEOPLE[0]], is_guest: false }, tx) };
    if (!actor.is_owner) throw Error("Marta does not own the agency");
    for (const [name, id] of Object.entries(ids)) {
      const { permisos } = await permissions.checkCatalogue(id, tx);
      for (const [app, action, label] of GIVE) {
        const has = permisos[app]?.[action] === "*";
        const past = !has && (await tx.query("SELECT 1 FROM permisos_audit WHERE scope='persona' AND target_id=$1 AND app=$2 AND action=$3 LIMIT 1", [id, app, action])).length;
        if (!has && !past) changes.push({ kind: "persona", user_id: id, app, action, clients: "*" });
        lines.push(`${name} · ${label}: ${has ? "has it" : past ? "decided by hand, left so" : "given"}`);
      }
    }
    if (changes.length) {
      const { status, body } = await permissions.update(actor, { version: await permissions.version(tx), changes }, async () => actor);
      if (status !== 200) throw Error("the permissions: " + JSON.stringify(body));
    }
    // One transaction for everything: what these functions open again is this one.
    const ask = (input) => handleDepartures({ db: { tx: (work) => work(tx) }, permissions, actor: actor.id, authorized: async () => true, input, now: Date.now });
    const { body: now } = await ask(), mine = now.programs.find((one) => one.name === NAME), before = (await tx.query("SELECT programs FROM departure_programs")).some(({ programs }) => JSON.parse(programs).some((one) => one.name === NAME));
    if (mine?.url === page || !mine && before) lines.push(`${NAME} in the menu: ${mine ? "there" : "taken away by hand, left so"}`);
    else {
      const { status, body } = await ask({ action: "save", version: now.version, id: mine?.id, name: NAME, url: page, manage: page, responsible: mine?.responsible ?? PEOPLE[0] });
      if (status !== 200) throw Error("the link: " + JSON.stringify(body));
      lines.push(`${NAME} in the menu: put, to ${page}`);
    }
    return lines;
  });
  for (const line of said) console.log(line);
} catch (error) { console.error("Nothing was written:", error.message); process.exitCode = 1; } finally { await db.close(); }
