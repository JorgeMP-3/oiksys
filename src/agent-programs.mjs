// The company can stop an installed program without changing a single personal grant.
// A call holds the version for its whole lifetime, including the program's identity checks.
import T from "./es.mjs";
import { INSTALLED } from "./modules.mjs";
import { fail } from "./context.mjs";

// The portal itself, for the agent of a person: its search (oiksys.agent-search.v1) and Inicio (oiksys.agent-home.v1). No application can take these names.
export const PORTAL = "oiksys", HOME = "oiksys-home", ACTIVITY = "oiksys-activity", PAGES = "oiksys-pages", OURS = new Set([PORTAL, HOME, ACTIVITY, PAGES]);
export const programs = new Map([[PORTAL, { key: "agent_program." + PORTAL, label: T.agentSearch.program }], [HOME, { key: "agent_program." + HOME, label: T.agentHome.program }], [ACTIVITY, { key: "agent_program." + ACTIVITY, label: T.activity.program }], ...[...INSTALLED.values()]
  .filter(app => app.manifest.agent_operations?.some(op => app.readInstances[op.id + "@" + op.version]))
  .map(app => [app.id, { key: "agent_program." + app.id, label: app.program ?? app.label,
    proposals: app.manifest.agent_operations.some(op => op.tipo === "accion" && app.readInstances[op.id + "@" + op.version]),
    // The actions of a program with an MCP of its own are chosen in its way out (oiksys.outside-mcp.v1, section 8).
    ...(app.mcp ? { actions: `/api/${app.path}/_key/actions` } : {}),
    // And the key of a bot of the company is put in a page of its own (oiksys.telegram.v1, section 2).
    ...(app.bot ? { bot: `/${app.path}/_key/` } : {}) }])]);

// Keep existing installations working on their first start. Never silently recreate a lost decision.
export async function preparePrograms(db, now) {
  await db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    for (const { key } of programs.values()) {
      await tx.run(`INSERT INTO settings (key, value, updated_by, updated_at)
        SELECT $1, 'true', 'host', $2 WHERE NOT EXISTS (SELECT 1 FROM settings_audit WHERE key=$1)
        ON CONFLICT DO NOTHING`, [key, now()]);
    }
  });
}

export const programLabel = id => id === PAGES ? T.privatePages.program : programs.get(id).label;

const off = Object.freeze({ enabled: false, version: 0 });

// Read only. Call after checking the person and their grant, inside the caller's snapshot or locked transaction.
export async function programState(tx, appId) {
  // Private pages have their own installation switch. A closed installation registers no operation.
  if (appId === PAGES) return { enabled: true, version: 1 };
  const program = programs.get(appId);
  if (!program) return off;
  const [row] = await tx.query(`SELECT s.value, s.updated_by, a.id, a.new_value FROM settings s LEFT JOIN LATERAL
    (SELECT id, new_value FROM settings_audit WHERE key=s.key ORDER BY id DESC LIMIT 1) a ON true
    WHERE s.key=$1`, [program.key]).catch(() => []);
  if (!row) return off;
  const version = Number(row.id ?? 0);
  const known = row.id === null ? row.updated_by === "host" : row.new_value === "true";
  return { enabled: Number.isSafeInteger(version) && row.value === "true" && known, version };
}

export async function requireProgram(tx, appId, previousVersion) {
  const { enabled, version } = await programState(tx, appId);
  if (!enabled || previousVersion !== undefined && version !== previousVersion) fail(409, "program_off");
  return version;
}
