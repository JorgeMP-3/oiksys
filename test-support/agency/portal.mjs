// The same day in the company to look at and in the installed copy. In the latter this file runs in the portal.
// Its clock can be UTC, even when the applications and the people of the company have already begun another day.
function calendar(sample, day, timeZone) {
  const shift = Date.parse(day) - Date.parse(sample.day);
  const date = value => new Date(Date.parse(value.slice(0, 10)) + shift).toISOString().slice(0, 10);
  const zone = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" });
  // These are Madrid working hours, well after a possible change of the clocks. Keep the hour on the new date.
  function at(value) {
    const local = date(value) + value.slice(10);
    const offset = zone.formatToParts(Date.parse(local + "Z")).find(part => part.type === "timeZoneName").value.slice(3);
    return Date.parse(local + (offset || "Z"));
  }
  return { date, at };
}

// A name on its own is never authority to grant anything in an installation. The IDs are those of the invented
// agency, also when the Home team tries the update on a copy. The throwaway company has new IDs every time.
async function directory(tx, sample, installed) {
  const ids = {};
  for (const [key, name] of Object.entries({ ...sample.people, ...sample.clients })) {
    const rows = await tx.query(Object.hasOwn(sample.people, key)
      ? "SELECT user_id AS id FROM identities WHERE name=$1 FOR SHARE"
      : "SELECT id FROM oiksys_clients WHERE name=$1 AND state='active' FOR SHARE", [name]);
    if (rows.length !== 1 || (installed && rows[0].id !== sample.installed[key])) throw Error("Missing, ambiguous or changed: " + name);
    ids[key] = rows[0].id;
  }
  return ids;
}

async function grant({ tx, permissions, ids, sample, lines, change, bea }) {
  const changes = [], clients = Object.keys(sample.clients).map(key => ids[key]);
  for (const [app, action] of [["campaigns", "aprobar"], ["context", "confirmar"]]) {
    // Removing even the exception itself leaves an audit entry. A repeat never gives it back.
    const past = await tx.query("SELECT 1 FROM permisos_audit WHERE scope='persona' AND target_id=$1 AND app=$2 AND action=$3 LIMIT 1", [ids.bea, app, action]);
    const leave = past.length || bea.sources[app]?.[action];
    if (!leave) {
      const [reads, edits] = await permissions.reaches(ids.bea, [[app, "leer"], [app, "editar"]], tx);
      if (!clients.every(id => reads.has(id) && edits.has(id))) throw Error("Bea no longer has her four clients");
      changes.push({ kind: "persona", user_id: ids.bea, app, action, clients });
    }
    lines.push(`Bea Soto · ${app} · ${action}: ${leave ? "left as found" : "granted for four clients"}`);
  }
  if (changes.length) await change(changes);
}

async function knowledge({ tx, store, handleContext, sample, ids, lines, history }) {
  // Check earlier titles too. A text which has been edited or removed belongs to the person who did so.
  const known = await tx.query(`SELECT c.id, v.title, v.body FROM oiksys_context c JOIN oiksys_context_versions v ON v.context_id=c.id
    WHERE c.client_id=$1 UNION ALL SELECT id, NULL, NULL FROM oiksys_context_deletions WHERE client_id=$1`, [ids.bakery]);
  // They were committed together. Even one ID in the deletion log means that the entire batch was considered,
  // including any texts matched under a different title that have since been removed.
  const batch = sample.texts.map((_, i) => `a9e0c1a0-0000-4000-8001-00000000000${i}`);
  const done = known.some(row => batch.includes(row.id));
  for (const [i, item] of sample.texts.entries()) {
    const { title, text, by, confirmed } = item, id = batch[i];
    const found = done || known.some(row => row.id === item.original || row.title === title || row.title === item.alias || row.body === text);
    if (!found) {
      const path = "/api/bff/v1/clients/" + ids.bakery + "/context/" + id;
      const as = who => ({ identity: { id: ids[who], is_guest: false }, authorized: async () => ({ is_owner: who === "marta" }) });
      const context = store(item.date);
      await handleContext(context, { ...as(by), path, method: "PUT", body: async () => ({ version: 0, title, text }) });
      // Only in the throwaway company. Nora confirmed an old text on photos. Her permission for that
      // client ends in this same transaction, before anyone can sign in with it.
      if (confirmed === "nora") await history?.([ids.bakery]);
      await handleContext(context, { ...as(confirmed), path: path + "/confirm", method: "POST", body: async () => ({ version: 1 }) });
      if (confirmed === "nora") await history?.(null);
    }
    lines.push(`Obrador Lumbre · ${title}: ${found ? "left as found" : "written and confirmed"}`);
  }
}

/** Holds the portal lock until both applications have checked what they can put in their own transactions. */
export async function portalDay({ db, config, portal, sample, day, installed = false }, ready) {
  const [{ SettingsStore }, { RoleStore }, { Membership }, { PermissionsStore }, { ContextStore, handleContext }, { COMPANY, TIME_ZONE }] = await Promise.all(
    ["admin-settings.mjs", "roles.mjs", "membership.mjs", "permissions.mjs", "context.mjs", "installation.mjs"].map(file => import(new URL(file, portal).href)));
  if (installed && COMPANY !== "Agencia Tejado") throw Error("This is not the invented agency");
  day ??= new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date());
  const { date, at } = calendar(sample, day, TIME_ZONE);
  return db.tx(async tx => {
    const roles = new RoleStore(tx, config.matrix, config.ownerIds, Date.now, new SettingsStore(tx, config.matrix));
    roles.membership = new Membership(tx, config.membershipMode);
    const permissions = new PermissionsStore(tx, config.matrix, roles), lines = [];
    await permissions.lock(tx);
    const ids = await directory(tx, sample, installed);
    const team = {};
    for (const key of Object.keys(sample.people)) team[key] = await permissions.checkCatalogue(ids[key], tx);
    const actor = { id: ids.marta, ...await roles.effective({ id: ids.marta, is_guest: false }, tx) };
    if (!actor.is_owner || team.bea.role !== "member") throw Error("The roles of the agency have changed");
    const change = async changes => {
      const result = await permissions.update(actor, { version: await permissions.version(tx), changes }, async () => actor);
      if (result.status !== 200) throw Error("Could not set agency permissions: " + result.status);
    };
    await grant({ tx, permissions, ids, sample, lines, change, bea: team.bea });
    const history = installed ? null : clients => change([{ kind: "persona", user_id: ids.nora, app: "context", action: "confirmar", clients }]);
    const store = value => new ContextStore(tx, permissions, () => at(value + "T12:00"));
    await knowledge({ tx, store, handleContext, sample, ids, lines, history });

    // Check both reading and the particular action, as the applications do. A repeat may leave a decision
    // someone is no longer allowed to make. The applications check these flags only for new work.
    const grants = {};
    for (const key of Object.keys(sample.people)) {
      const [read, edit, approve, visits, book] = await permissions.reaches(ids[key],
        [["campaigns", "leer"], ["campaigns", "editar"], ["campaigns", "aprobar"], ["appointments", "leer"], ["appointments", "editar"]], tx);
      grants[key] = { upload: id => read.has(id) && edit.has(id), decide: id => read.has(id) && approve.has(id), book: id => visits.has(id) && book.has(id) };
    }
    const label = item => sample.clients[item.client] + " · " + (item.name ?? item.reason);
    const pieces = sample.pieces.map(item => {
      const client = ids[item.client];
      return { client, name: item.name, label: label(item), due: date(item.due), original: installed && item.original,
        versions: item.versions.map(({ by, at: when, decision, ...version }) => ({
          ...version, by: ids[by], at: at(when), allowed: grants[by].upload(client) && (!decision || grants[decision.by].decide(client)),
          decision: decision && { ...decision, by: ids[decision.by], at: at(decision.at) },
        })) };
    });
    const visits = sample.visits.map(item => ({ ...item, client: ids[item.client], label: label(item), date: date(item.date),
      by: ids[item.by], allowed: grants[item.by].book(ids[item.client]) }));
    return ready({ day, lines, pieces, visits });
  });
}

export async function installedPortal(sample, ready) {
  const { pathToFileURL } = await import("node:url"), portal = pathToFileURL(process.cwd() + "/src/");
  const [{ loadConfig }, { connect, ready: current }] = await Promise.all(["config.mjs", "db.mjs"].map(file => import(new URL(file, portal).href)));
  const config = await loadConfig(), db = connect(config.database);
  try {
    if (!await current(db)) throw Error("The database is not that of this version");
    await portalDay({ db, config, portal, sample, installed: true }, ready);
  } finally { await db.close(); }
}
