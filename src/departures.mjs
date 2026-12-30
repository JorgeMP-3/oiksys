// The identity audit is the source. Reading, checking Plane and keeping reminders all happen after the cut.
import D from "../public/_frame/v1/es-departures.js";
import { planeMembership } from "./plane-membership.mjs";
import { checkProject, projectDepartures, publicProject } from "./project-departures.mjs";
import { randomUUID } from "node:crypto";
import { legible } from "./characters.mjs";
import { INSTALLATION } from "./installation.mjs";
import { applicationKind, INSTALLED } from "./modules.mjs";

const tasks = INSTALLED.get("plane-tasks"), workspace = tasks?.outside ??
  (INSTALLATION.plane && INSTALLATION.plane + "/" + INSTALLATION.workspace);
export const programs = [
  ...[...INSTALLED.values()].filter(app => applicationKind(app) === "integrated")
    .map(app => ({ id: app.id, name: app.label, kind: "integrated" })),
  ...(workspace ? [{ id: "plane", name: "Plane", kind: tasks?.outside ? "connected" : "link",
    ...(tasks?.outside ? { application: { id: tasks.id, name: tasks.label } } : {}), url: workspace, manage: workspace + "/settings/members" }] : []),
  ...["correo", "vault"].filter(id => INSTALLATION[id]).map(id => ({ id, kind: "link", url: INSTALLATION[id], manage: INSTALLATION[id] })),
];
const invalid = { status: 400, body: { error: "invalid_request" } };
const changed = { status: 409, body: { error: "changed" } };
const ok = body => ({ status: 200, body });
const readList = async tx => {
  const [last] = await tx.query("SELECT version, programs FROM departure_programs ORDER BY version DESC LIMIT 1");
  return { version: last?.version ?? 0, entries: last ? JSON.parse(last.programs) : [] };
};
const combined = (base, entries) => [
  ...base.map(app => ({ ...app, ...entries.find(one => one.id === app.id) })),
  ...entries.filter(one => one.custom),
];
const word = text => typeof text === "string" && text.trim() === text && text.length <= 60 && legible(text) && !/\p{Default_Ignorable_Code_Point}/u.test(text);
const address = text => {
  if (typeof text !== "string" || text.length > 512 || !legible(text) || !/^https:\/\/[^\s\\]+$/.test(text) || !URL.canParse(text)) return null;
  const url = new URL(text);
  return url.username || url.password || url.search || url.hash ? null : url.href;
};
const simple = name => name.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

// This is the entire projection for the team. No management addresses, responsibilities or past lists.
export async function teamLinks(db) {
  const { entries } = await readList(db);
  return entries.filter(one => one.custom && word(one.name) && address(one.url))
    .map(({ id, name, url }) => ({ id, name, url }));
}

async function edit(tx, input, actor, at) {
  const { version, entries } = await readList(tx);
  if (input.version !== version) return changed;
  const all = combined(programs, entries), old = all.find(one => one.id === input.id);
  if (input.id && (!old || old.kind === "integrated")) return invalid;
  const next = entries.filter(one => one.id !== input.id);
  if (input.action === "remove") {
    if (!old?.custom) return invalid;
  } else {
    if (!word(input.responsible) || next.length >= 50) return invalid;
    const entry = { id: old?.id ?? randomUUID(), responsible: input.responsible };
    if (!old || old.custom) {
      const names = all.filter(one => one.id !== input.id).map(one => one.name || (one.id === "vault" ? D.account : D.mail));
      if (!word(input.name) || !address(input.url) || !address(input.manage)
        || ["OikSys", "Plane", tasks?.label, ...names].some(label => label && simple(label) === simple(input.name))) return invalid;
      Object.assign(entry, { name: input.name, kind: "link", url: address(input.url), manage: address(input.manage), custom: true });
    } else if (old.kind === "link") {
      if (!address(input.manage)) return invalid;
      entry.manage = address(input.manage);
    }
    next.push(entry);
  }
  await tx.run(`INSERT INTO departure_programs (after_event, programs, actor, at)
    SELECT coalesce(max(id),0), $1, $2, $3 FROM oiksys_identity_audit`, [JSON.stringify(next), actor, at]);
  return ok({ saved: true });
}

// Only the last disable of a currently disabled account. IDs, never a clock or the name of a person, order the events.
async function departures(tx, event = null) {
  const rows = await tx.query(`SELECT a.id::text AS event, a.user_id, a.at, a.departure,
    (SELECT programs FROM departure_programs WHERE after_event < a.id ORDER BY version DESC LIMIT 1) AS entries
    FROM oiksys_identity_audit a JOIN oiksys_users u ON u.id=a.user_id
    WHERE u.status='disabled' AND a.departure IS NOT NULL AND ($1::text IS NULL OR a.id::text=$1)
    AND a.id=(SELECT max(id) FROM oiksys_identity_audit WHERE action='user_disabled' AND user_id=a.user_id)
    ORDER BY a.id DESC`, [event]);
  const checks = rows.length ? await tx.query(`SELECT event::text,program,checked_at,failed_since,finished_by,finished_name
    FROM departure_checks WHERE event=ANY($1::bigint[])`, [rows.map(row => row.event)]) : [];
  return rows.map(({ event, user_id, at, departure, entries }) => {
    const { programs, generation } = JSON.parse(departure);
    return { event, user_id, at: Number(at), generation, programs: combined(programs, entries ? JSON.parse(entries) : []).map(app => {
      const row = checks.find(check => check.event === event && check.program === app.id);
      if (!row) return app;
      return { ...app, checked: Number(row.checked_at), failed: row.failed_since === null ? null : Number(row.failed_since),
        finished: row.finished_by && { id: row.finished_by, name: row.finished_name } };
    }) };
  });
}

export async function handleDepartures({ db, permissions, actor, authorized, input, issue, fetchImpl, now }) {
  const transact = work => db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    if (!await authorized(tx)) return { status: 403, body: { error: "forbidden" } };
    return work(tx);
  });
  if (input === undefined) return transact(async tx => {
    const { entries, version } = await readList(tx);
    return ok({ schema_version: "oiksys.departures.v1", version, programs: combined(programs, entries),
      projects: (await projectDepartures(tx, permissions, actor)).map(publicProject),
      departures: (await departures(tx)).map(({ generation, ...rest }) => rest) });
  });
  if (["preview", "project"].includes(input?.action)) return checkProject({ input, transact, permissions, actor, now, issue, fetchImpl });
  if (["save", "remove"].includes(input?.action)) return transact(tx => edit(tx, input, actor, now()));
  if (!["check", "done"].includes(input?.action) || typeof input.event !== "string" || !/^\d{1,20}$/.test(input.event)) return invalid;
  const find = async tx => {
    const [exit] = await departures(tx, input.event);
    const app = exit?.programs.find(one => one.id === input.program);
    if (!app || app.kind !== (input.action === "check" ? "connected" : "link")) return null;
    return { exit, app };
  };
  const lookup = await transact(async tx => {
    const target = await find(tx);
    if (!target) return changed;
    if (target.app.finished) return ok({ saved: true });
    return target;
  });
  if (lookup.status) return lookup;
  const { exit, app } = lookup;
  // No lock or transaction is held during either network call.
  const member = app.kind === "connected"
    ? app.url === tasks?.outside ? await planeMembership(issue, fetchImpl, { person: exit.user_id, generation: exit.generation }) : null
    : false;
  return transact(async tx => {
    const current = await find(tx);
    if (!current) return changed;
    if (current.app.finished || current.app.checked !== app.checked) return ok({ saved: true });
    const at = now(), [person] = await tx.query("SELECT name FROM identities WHERE user_id=$1", [actor]);
    await tx.run(`INSERT INTO departure_checks(event,program,checked_at,failed_since,finished_by,finished_name)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(event,program) DO UPDATE SET checked_at=excluded.checked_at,
      failed_since=excluded.failed_since,finished_by=excluded.finished_by,finished_name=excluded.finished_name`,
      [exit.event, app.id, at, member === null ? app.failed ?? at : null, member === false ? actor : null, member === false ? person?.name ?? null : null]);
    return ok({ saved: true });
  });
}
