// ROOT=<version> node leak.mjs out.json : every answer about clients, for everybody, in one flat map; then, when the version has it, the new grant given and withdrawn.
import { writeFileSync } from "node:fs"; import * as H from "./h27.mjs"; const { PEOPLE, P, ROLE, PLANE } = H, f = await H.start(), { c } = f;
const names = Object.fromEntries(Object.entries(c).map(([k, v]) => [v, k])), nm = v => JSON.parse(JSON.stringify(v ?? null).replace(/cl_[0-9a-hjkmnp-tv-z]{26}/g, x => names[x] ? "<" + names[x] + ">" : x));
for (const [p, app, action, list] of [["ana", "anuncios", "leer", ["Ads", "Moved"]], ["ana", "crm", "leer", ["Crm"]], ["ana", "anuncios", "editar", ["Ads"]], ["bea", "tableros", "leer", ["Tab"]], ["bea", "plane", "leer", ["Plan"]], ["ana", "crm", "editar", "*"]])
  { const r = await f.grant({ kind: "persona", user_id: PEOPLE[p], app, action, clients: list === "*" ? "*" : list.map(k => c[k]).sort() }); if (r.s !== 200) throw new Error(JSON.stringify([r.s, r.b])); }
for (const p of ["ana", "bea", "admin", "carla"]) await f.grant({ kind: "persona", user_id: PEOPLE[p], app: "mcp", action: "leer", clients: "*" });
if (PLANE) { f.projects.set(PEOPLE.ana, [P(3), P(6)]); f.projects.set(PEOPLE.guest, [P(1)]); f.projects.set(PEOPLE.carla, [P(2)]); }
const S = JSON.stringify; for (const k in PEOPLE) await f.as(k, "/auth/session");
const APPS = ["plane", "anuncios", "crm", "tableros", "clientes"];
async function photo() { const o = {}, jobs = [];
  const put = (k, go) => jobs.push(() => go().then(r => { const b = nm(r.b); if (b && typeof b === "object") { delete b.permisos_version; delete b.registro_version; delete b.csrf_token; delete b.expires_at; if (Array.isArray(b.clients)) b.clients.sort((x, y) => S(x) < S(y) ? -1 : 1); for (const x of b.fuentes ?? []) x.resultados.sort((x, y) => S(x) < S(y) ? -1 : 1); } o[k] = [r.s, b]; }));
  for (const [k, id] of Object.entries(PEOPLE)) {
    for (const p of ["/api/bff/v1/my-clients", "/api/bff/v1/clientes", "/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/buscar?q=zz", "/api/herramientas/v1", "/api/capacidades/v1", "/auth/session", "/api/admin/permisos", "/api/admin/client-registry", "/api/admin/clients"]) put(k + " " + p, () => f.as(k, p));
    put(k + " svc personas", () => f.svc("/internal/permisos/v1/personas/" + id));
    for (const a of APPS) { put(`${k} svc clientes ${a}`, () => f.svc(`/internal/permisos/v1/clientes?persona=${id}&app=${a}&accion=leer`));
      put(`${k} ads-svc clientes ${a}`, () => f.svc(`/internal/permisos/v1/clientes?persona=${id}&app=${a}&accion=leer`, f.adsSecret));
      for (const act of ["leer", "editar"]) { put(`${k} svc comprobar ${a} ${act} -`, () => f.svc(`/internal/permisos/v1/comprobar?persona=${id}&app=${a}&accion=${act}`)); for (const [n, v] of [...Object.entries(c), ["P1", P(1)], ["P3", P(3)], ["none", "cl_" + "0".repeat(26)]]) put(`${k} svc comprobar ${a} ${act} ${n}`, () => f.svc(`/internal/permisos/v1/comprobar?persona=${id}&app=${a}&accion=${act}&cliente=${v}`)); } } }
  for (const a of APPS) { put("svc directorio " + a, () => f.svc(`/internal/directorio/v1/destinatarios?app=${a}&accion=leer`)); put("svc nombres " + a, () => f.svc(`/internal/directorio/v1/nombres?app=${a}`)); }
  await Promise.all(Array.from({ length: 24 }, async () => { while (jobs.length) await jobs.pop()(); })); return o; }
const diff = (a, b) => Object.keys(b).filter(k => S(a[k]) !== S(b[k]));
const seen = async () => { const o = {}; for (const k in PEOPLE) { const r = await f.as(k, "/api/bff/v1/my-clients"); o[k] = r.s === 200 ? r.b.clients.map(x => names[x.id] + (x.plane_project_id ? "+p" : "") + (x.directory_only ? "*" : "")).join(",") : r.s; } return S(o); };
const first = await photo(); writeFileSync(process.argv[2], S(first)); console.log(Object.keys(first).length, "answers; with nobody holding it, my-clients:", await seen());
console.log("statuses", S(Object.values(first).reduce((n, [s]) => (n[s] = (n[s] ?? 0) + 1, n), {})));
// where a change is allowed to show: only in the directory's own surfaces
const allowed = k => / svc (clientes|comprobar) clientes/.test(k) || /my-clients$|my-permissions$|buscar\?q=zz$|svc personas$/.test(k) || /^svc (directorio|nombres) clientes$/.test(k) || /\/api\/admin\/permisos$/.test(k);
const strip = ([s, b], k) => { if (k.endsWith("my-permissions") && b?.apps) return [s, b.apps.filter(a => a.id !== "clientes")]; if (k.endsWith("svc personas") && b?.permisos) { const { clientes, ...r } = b.permisos; return [s, { ...b, permisos: r }]; } if (k.endsWith("my-clients") && b?.clients) return [s, b.clients.filter(x => !x.directory_only)]; if (k.includes("buscar") && b?.fuentes) return [s, b.fuentes.map(x => ({ ...x, resultados: x.resultados.filter(r => !r.url.startsWith("/next/clientes/")) }))]; return null; };
async function step(title, changes, who) { const r = await f.grant(...changes); const now = await photo(), d = diff(first, now), bad = d.filter(k => !allowed(k)), inner = d.filter(k => { const a = strip(first[k], k), b = strip(now[k], k); return b && S(a) !== S(b) && PLANE; }), others = d.filter(k => who && !/^svc |api\/admin/.test(k) && !who.includes(k.split(" ")[0]));
  console.log(`\n${title}: PUT ${r.s}${r.s !== 200 ? " " + S(r.b) : ""} | ${d.length} answers changed, outside the directory: ${bad.length}, inside but not directory: ${inner.length}, other people: ${others.length}`, [...bad, ...inner, ...others].slice(0, 6).join(" ; ")); console.log("  my-clients:", await seen()); return now; }
const D = { app: "clientes", action: "leer" }, per = (k, clients) => ({ kind: "persona", user_id: PEOPLE[k], ...D, clients }), rol = clients => ({ kind: "rol", role: ROLE, ...D, clients });
if ((await f.as("owner", "/api/admin/permisos")).b.apps.some(a => a.id === "clientes")) {
  if (process.env.PART !== "2") {
  await step("carla: Bare", [per("carla", [c.Bare])], ["carla"]);
  var n = await step("carla: Bare, Ads, Old(archived)", [per("carla", [c.Bare, c.Ads, c.Old].sort())], ["carla"]); console.log("  search carla:", S(n["carla /api/bff/v1/buscar?q=zz"][1].fuentes[0].resultados.map(r => r.titulo + " " + r.url.split("?")[0])));
  await step("role " + ROLE + ": Tab", [rol([c.Tab])], ["carla", "ana", "bea"]);
  n = await step("ana: Ads and Bare on top of Ads in Anuncios", [per("ana", [c.Ads, c.Bare].sort())], ["carla", "ana", "bea"]); console.log("  search ana:", S(n["ana /api/bff/v1/buscar?q=zz"][1].fuentes[0].resultados.map(r => r.titulo + " " + r.url.split("?")[0])));
  }
  if (process.env.PART !== "1") {
  await f.grant(rol([c.Tab]), per("ana", [c.Ads, c.Bare].sort()));
  await step("carla: *", [per("carla", "*")], ["carla", "ana", "bea"]);
  await step("carla: [] and everything back", [per("carla", []), per("ana", null), rol(null)], ["carla"]);
  const end = await step("carla: exception withdrawn", [per("carla", null)], []); console.log("  equal to the start:", diff(first, end).filter(k => !k.endsWith("/api/admin/permisos")).length === 0, diff(first, end).join(" "));
  for (const [t, ch] of [["guest", per("guest", [c.Bare])], ["unclassified", per("loose", [c.Bare])], ["project id", per("carla", [P(1)])], ["editar", { ...per("carla", "*"), action: "editar" }], ["borrar", { ...per("carla", "*"), action: "borrar" }], ["agent", { kind: "agente", agent_id: "ag_" + "a".repeat(20), ...D, clients: "*" }], ["role client", { kind: "rol", role: "client", ...D, clients: "*" }]]) { const r = await f.grant(ch); console.log("refused?", t, r.s, S(r.b)); }
  for (const k of ["admin", "ana", "guest"]) { const v = (await f.as("owner", "/api/admin/permisos")).b.version, r = await f.write(k, "PUT", "/api/admin/permisos", { version: v, changes: [{ ...per(k, "*") }] }); console.log("gives it to themselves:", k, r.s, S(r.b)); }
  }
}
await f.close(); process.exit(0);
