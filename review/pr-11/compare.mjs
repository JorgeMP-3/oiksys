// Every combination of role, section and saved change, decided by the code of before and of the change.
const root = new URL("..", import.meta.url).pathname;
const load = async v => ({
  roles: await import(`${root}${v}/src/roles.mjs`), acceso: await import(`${root}${v}/src/acceso.mjs`),
  ajustes: await import(`${root}${v}/src/ajustes.mjs`), views: await import(`${root}${v}/src/views.mjs`),
  menu: await import(`${root}${v}/public/_frame/v1/menu-model.js`),
});
const [before, after] = await Promise.all([load("old"), load("new")]);
const { readFileSync } = await import("node:fs");
const agencyOld = JSON.parse(readFileSync(`${root}old/content/roles.json`)), agencyNew = JSON.parse(readFileSync(`${root}new/deploy/example/roles.json`));
const OWNER = "00000000-0000-4000-8000-000000000001", P = "00000000-0000-4000-8000-000000000002";
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)], some = (a, p) => a.filter(() => rnd() < p);
const LEVELS = ["full", "partial", "none"];
const sectionIds = [...new Set([...agencyOld.sections.map(s => s.id), "agenda", "stock"])];
const roleIds = [...agencyOld.roles.map(r => r.id), "mechanic", "reception"];

async function decide(side, matrix, rows, stored, person) {
  const db = { query: async sql => /role_access/.test(sql) ? rows : /FROM settings/.test(sql) ? (stored === undefined ? [] : [{ key: "administran.roles", value: JSON.stringify(stored) }]) : /role_assignments/.test(sql) ? (person.assigned ? [{ role: person.assigned }] : []) : [] };
  const settings = new side.ajustes.SettingsStore(db, matrix), store = new side.roles.RoleStore(db, matrix, [OWNER], Date.now, settings), access = new side.acceso.AccessStore(db, matrix, store);
  const me = { id: person.id, is_guest: person.guest, ...await store.effective({ id: person.id, is_guest: person.guest }) };
  const levels = await access.forRole(me.role), out = { manage: me.can_manage_roles };
  for (const s of sectionIds) {
    out[`api ${s}`] = store.canSee(me, s, levels);
    out[`menu ${s}`] = matrix.sections.some(x => x.id === s) && side.menu.sectionVisible(matrix, me, me.role, s);
    out[`view ${s}`] = side.views.entryVisible(matrix, me, levels, s);
  }
  return out;
}
const people = [{ id: P, guest: true }, { id: P, guest: false }, { id: OWNER, guest: false }, ...roleIds.map(assigned => ({ id: P, guest: false, assigned })), { id: P, guest: true, assigned: "admin" }, { id: OWNER, guest: false, assigned: "paid" }];
const show = new Map(), count = { cases: 0, more: 0, less: 0 };
async function compare(name, mOld, mNew, rows, stored) {
  for (const person of people) {
    const [a, b] = await Promise.all([decide(before, mOld, rows, stored, person), decide(after, mNew, rows, stored, person)]);
    for (const k of Object.keys(b)) { count.cases++;
      if (Boolean(a[k]) === Boolean(b[k])) continue;
      const kind = b[k] ? "more" : "less"; count[kind]++;
      const key = `${name}: ${kind} · ${k.split(" ")[0]} · ${person.guest ? "guest" : person.assigned ? (mNew.roles.some(r => r.id === person.assigned) ? "role" : "removed role") : person.id === OWNER ? "owner" : "no role"}`;
      if (!show.has(key)) show.set(key, { n: 0, example: { person, k, rows: rows.slice(0, 3), stored } }); show.get(key).n++;
    }
  }
}
// 1. The agency as it is: every single saved change, and every saved list of who administers.
for (const role of roleIds) for (const section of sectionIds) for (const level of LEVELS) await compare("agency", agencyOld, agencyNew, [{ role, section, level }], undefined);
const team = agencyOld.roles.map(r => r.id).filter(r => r !== "client");
for (let i = 0; i < 1 << team.length; i++) await compare("agency admins", agencyOld, agencyNew, [], team.filter((_, n) => i >> n & 1));
for (const odd of [["gone"], ["gone", "paid"], ["admin", "admin"], "admin", null, 5, ["client"], ["client", "paid"]]) await compare("agency odd admins", agencyOld, agencyNew, [], odd);
console.log("agency", JSON.stringify(count)); 
// 2. Other companies: random matrices, with changes saved for things they no longer have.
const wrong = [];
for (let n = 0; n < 4000; n++) {
  const sections = [{ id: "home", label: "Inicio", status: "ready" }, ...some(sectionIds.filter(s => s !== "home"), .5).map(id => ({ id, label: id, status: pick(["ready", "ready", "module", "soon"]), href: `/${id}/` }))];
  const roles = ["admin", "client", ...some(roleIds.filter(r => !["admin", "client"].includes(r)), .5)].map(id => ({ id, label: id, access: Object.fromEntries(some(sections, .7).map(s => [s.id, pick(LEVELS)])) }));
  const matrix = { version: 1, sections, roles, departments: [], administrators: some(roles.map(r => r.id).filter(r => r !== "client"), .3) };
  const rows = Array.from({ length: 6 }, () => ({ role: pick(roleIds), section: pick(sectionIds), level: pick(LEVELS) }));
  const stored = rnd() < .5 ? undefined : some(roleIds, .3);
  for (const person of people) {
    const got = await decide(after, matrix, rows, stored, person), role = person.guest ? "client" : person.assigned ?? (person.id === OWNER ? "admin" : null);
    const allowedAdmins = stored === undefined ? matrix.administrators : stored.filter(r => r !== "client" && roles.some(x => x.id === r));
    if (got.manage !== (!person.guest && (person.id === OWNER || allowedAdmins.includes(role)))) wrong.push(["manage", person, stored, matrix.administrators, got.manage]);
    for (const s of sectionIds) {
      const has = sections.find(x => x.id === s), own = roles.find(r => r.id === role), row = rows.findLast(r => r.role === role && r.section === s && ["home", "plan", "results", "studio", "paid"].includes(s));
      const level = own && has ? (role !== "client" && row ? row.level : own.access[s]) : undefined;
      const should = Boolean(has) && (role === null ? ["home", "results", "studio", "paid"].includes(s) : ["full", "partial"].includes(level));
      for (const how of ["api", "menu", "view"]) if (got[`${how} ${s}`] && !should) wrong.push([how, s, person.guest ? "guest" : role ?? "no role", level ?? "no level", has?.status]);
    }
  }
}
const table = new Map(); for (const [how, s, who, level] of wrong) { const w = typeof who === "string" ? (["guest", "no role"].includes(who) ? who : "a role") : JSON.stringify(who); const k = `${how} · ${s} · ${w} · ${level}`; table.set(k, (table.get(k) ?? 0) + 1); }
console.log("other companies: shown although the matrix says no"); for (const [k, n] of [...table].sort()) console.log("  ", n, k);
console.log("differences on the agency:"); for (const [k, v] of show) console.log("  ", v.n, k, JSON.stringify(v.example));
