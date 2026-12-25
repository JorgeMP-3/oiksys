const base = "http://localhost:8080", O = "https://taller.example";
const uid = (await import("node:fs")).readFileSync("/root/sec/uid", "utf8").trim();
async function login(sub, name, mfa = true) { const a = await fetch(base + "/auth/oidc/login", { redirect: "manual" }); const u = new URL(a.headers.get("location")), flow = a.headers.getSetCookie()[0].split(";")[0];
  const code = Buffer.from(JSON.stringify({ sub, name, mfa, nonce: u.searchParams.get("nonce") })).toString("base64url");
  const r = await fetch(base + "/auth/oidc/callback?" + new URLSearchParams({ state: u.searchParams.get("state"), code }), { redirect: "manual", headers: { cookie: flow } });
  const cookie = r.headers.getSetCookie().find(c => /^__Host-nexo=./.test(c))?.split(";")[0]; if (!cookie) return { refused: [r.status, r.headers.get("location")] };
  const s = async () => (await fetch(base + "/auth/session", { headers: { cookie } })).json(), f = await s();
  return { to: r.headers.get("location"), s, me: f.user, call: async (m, p, b) => { const x = await fetch(base + p, { method: m, redirect: "manual", headers: { cookie, origin: O, "content-type": "application/json", "x-csrf-token": f.csrf_token }, body: b && JSON.stringify(b) }); const t = await x.text(); try { return [x.status, JSON.parse(t)]; } catch { return [x.status, t.length + " bytes"]; } } }; }
const j = x => JSON.stringify(x).slice(0, 300), u = x => x && { guest: x.is_guest, role: x.role, owner: x.is_owner, manage: x.can_manage_roles, name: x.display_name };
console.log("methods", j(await (await fetch(base + "/auth/metodos")).json()));
console.log("stranger", j(await login("nobody", "X"))); console.log("owner without second factor", j(await login("subject-lucia", "Lucía Roble", false)));
const L = await login("subject-lucia", "Lucía Roble"); console.log("owner", L.to, j(u(L.me)), "is the configured id:", L.me?.id === uid);
for (const p of ["/next/", "/equipo/", "/next/clientes/", "/api/bff/v1/my-clients", "/api/admin/membership", "/api/admin/invitations"]) console.log(p, j(await L.call("GET", p)));
console.log("add client", j(await L.call("POST", "/api/admin/client-registry", { name: "Librería Papel de Río" })));
console.log("add account", j(await L.call("POST", "/api/admin/identities", { orden: "crear", issuer: "https://cuentas.taller.example/application/o/oiksys-app/", subject: "subject-mateo" })));
const M = await login("subject-mateo", "Mateo Lino"); console.log("new account, unclassified", j(u(M.me)), j(await M.call("GET", "/api/bff/v1/my-clients")));
console.log("-> team", j(await L.call("PUT", "/api/admin/membership", { user_id: M.me.id, member_type: "team" }))); console.log("Mateo", j(u((await M.s()).user)), j(await M.call("GET", "/api/bff/v1/my-clients")));
console.log("LOCK: owner -> guest", j(await L.call("PUT", "/api/admin/membership", { user_id: L.me.id, member_type: "client" }))); console.log("owner now", j(u((await L.s()).user)));
const L2 = await login("subject-lucia", "Lucía Roble"); console.log("owner signs in again", j(u(L2.me ?? null)), j(L2.refused ?? ""), "undo:", j(await L2.call("PUT", "/api/admin/membership", { user_id: uid, member_type: "team" })));
