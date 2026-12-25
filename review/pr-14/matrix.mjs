// node matrix.mjs base who,who  -> JSON {who:{path:[status, keys]}}
import { writeFileSync } from "node:fs";
const [base, whos, out] = process.argv.slice(2);
const Z = "00000000-0000-4000-8000-000000000000", C = "cl_" + "0".repeat(26);
const GET = `/auth/session /roles.json /search-index.json /profile-catalog.json /_shell/v1/nav.json /build-metadata.json /equipo/ /equipo /equipo/index.html /equipo/admin.js /equipo/admin.css /next/ /next/clientes/ /next/perfil/ /next/herramientas/ /next/noticias/ /next/webs/ /next/bandeja/ /next/planificador/ /next/estudio/ /next/resultados/ /next/paid-media/ /next/aplicaciones/ /next/guias/ /next/conectar/ /next/conectar/plane/ /next/conectar/correo/ /next/incidencias/ /guias/ /tu-proyecto/ /shell/ /movil/ /bienvenida/ /m/cortes/ /m/ejemplo/ /m/ /_shell/sin-acceso/equipo/
/api/admin/access /api/admin/audit /api/admin/clients /api/admin/config /api/admin/csp-informes /api/admin/identities /api/admin/invitations /api/admin/jev /api/admin/membership /api/admin/mfa /api/admin/people /api/admin/permisos /api/admin/roles /api/admin/whatsapp-binding /api/admin/client-registry /api/admin/personal-tokens /api/admin/adopted-enrollments
/api/bff/v1/administrators /api/bff/v1/buscar?q=ca&fuentes=clientes /api/bff/v1/clientes /api/bff/v1/my-clients /api/bff/v1/my-permissions /api/bff/v1/my-pieces /api/bff/v1/my-tools /api/bff/v1/personal-tokens /api/capacidades/v1 /api/herramientas/v1 /api/herramientas/v1/cortes /api/inicio/avisos /api/profile /api/views/v1 /api/webs /api/whatsapp-binding
/api/sections/results /api/sections/studio /api/sections/paid /api/sections/today /api/sections/inbox /api/sections/notifications /api/sections/notices /api/sections/plan /api/sections/planner /auth/metodos /auth/login /auth/plane/connect /auth/mcp/connect /internal/permisos/v1/comprobar /internal/client-registry/v1/clients /internal/identity/v1/plane/${Z} /healthz /readyz`.split(/\s+/);
const W = [["PUT", "/api/admin/membership", { user_id: "SELF", member_type: "team" }], ["PUT", "/api/admin/roles", { user_id: "SELF", role: "admin" }], ["PUT", "/api/admin/permisos", { version: 0, cambios: [] }], ["PUT", "/api/admin/config", {}], ["PUT", "/api/admin/access", {}], ["PUT", "/api/admin/mfa", {}],
  ["POST", "/api/admin/client-registry", { name: "Intruso" }], ["PATCH", "/api/admin/client-registry/" + C, { name: "x" }], ["POST", "/api/admin/invitations", { nombre: "x", correo: "x@veta.example", role: "admin" }], ["POST", "/api/admin/identities", { orden: "crear", issuer: "x", subject: Z }], ["PATCH", "/api/profile", { proposed_role: "admin" }]];
const res = {};
for (const who of whos.split(",")) { let cookie = "";
  if (who !== "nadie") { const r = await fetch(base + "/__entrar?quien=" + who, { redirect: "manual" }); cookie = r.headers.getSetCookie()[0].split(";")[0]; }
  else cookie = (await fetch(base + "/__salir", { redirect: "manual" })).headers.getSetCookie()[0].split(";")[0];
  const o = res[who] = {}; const s = await fetch(base + "/auth/session", { headers: { cookie } }).then(r => r.json()).catch(() => ({}));
  await Promise.all(GET.map(async p => { const r = await fetch(base + p, { headers: { cookie, accept: p.startsWith("/api") || p.startsWith("/auth") ? "application/json" : "text/html" }, redirect: "manual" }); const t = await r.text(); let body = null;
    try { body = JSON.parse(t); } catch { body = /<title>([^<]*)/.exec(t)?.[1] ?? (t ? "txt " + t.length : ""); } o["GET " + p] = [r.status, r.headers.get("location") ?? "", body]; }));
  if (who !== "dueno") for (const [m, p, b] of W) { const body = JSON.stringify(b).replace("SELF", s.user?.id ?? Z); const r = await fetch(base + p, { method: m, headers: { cookie, "content-type": "application/json", "x-csrf-token": s.csrf_token ?? "x" }, body }); o[m + " " + p] = [r.status, "", await r.json().catch(() => "")]; } }
writeFileSync(out, JSON.stringify(res));
const ps = Object.keys(res[whos.split(",").at(-1)]); console.log(["ruta", ...Object.keys(res)].join("\t"));
for (const p of new Set([...ps, ...Object.values(res).flatMap(Object.keys)])) console.log([p, ...Object.values(res).map(o => o[p] ? o[p][0] + (o[p][1] ? "→" + o[p][1] : "") : "-")].join("\t"));
