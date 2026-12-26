// What Administración needs to be alive in the two examples: accounts that come in, people invited, an agent, temporary
// accesses and a record of some days. All of it is written with the portal's own stores, so what is done in the page is
// really saved and checked. Only two things are pretended: the service that sends the mail of an invitation, and the
// departures of Plane, which belong to a module that is not in this repository.
import { randomBytes, randomUUID } from "node:crypto";
import { INSTALLATION } from "../../src/installation.mjs";
import { IdentityMap } from "../../src/auth-oidc/identity-map.mjs";
import { Invitations } from "../../src/invitations.mjs";
import { JevStore } from "../../src/jev.mjs";
import { createPersonalTokens } from "../../src/personal-tokens.mjs";
import { WhatsAppBindings } from "../../src/whatsapp-bindings.mjs";
import { GatewayError } from "../../src/auth-oidc/accounts-gateway.mjs";
import { OWNER, ANA } from "../../test-support/tools.mjs";
import { atWork, daysAgo } from "../calendar.mjs";

const issuer = INSTALLATION.loginIssuer, DAY = 86400_000, WEEK = 7 * DAY, yes = async () => true;
const door = { send: async (order) => ({ ...(order === "invitar" ? { subject: randomUUID() } : { ok: true }), expires_at: Date.now() + WEEK }) };
const whatsapp = { key: randomBytes(32) };
/** The services of the portal that Administración uses, on in the example of the agency. */
export const adminServices = { oidc: { signIn: false, client: { issuer } }, accountsGateway: door, whatsappBinding: whatsapp, personalTokens: true, adoptedResend: true };

/** Their name is in what Plane answers (server.mjs). */
export const JOINED = "00000000-0000-4000-8000-000000000191";

/** The sign-in of somebody with an account of OikSys, already with a second factor. Without one, only that of Plane. */
export async function anchorOf(db, id) {
  const [link] = await db.query("SELECT i.subject FROM oiksys_identities i JOIN oiksys_users u ON u.id=i.user_id WHERE i.issuer=$1 AND i.user_id=$2 AND u.status='active'", [issuer, id]);
  return link ? { oidc: { issuer, subject: link.subject, user_id: id, mfa: true } } : {};
}

// Two people who have not come in yet: one who has the mail, and one whose mail did not go out.
async function invited(server, sent, failed) {
  const make = (door, now) => new Invitations({ db: server.db, roles: server.roleStore, issuer, gateway: door, now }), actor = { id: OWNER }, at = daysAgo(2)();
  if (sent) await make({ send: async () => ({ subject: randomUUID(), expires_at: at + WEEK }) }, () => at).create(actor, sent, yes);
  if (!failed) return;
  const { id } = await make({ send: async () => { throw new GatewayError(503, "iam_unavailable"); } }, daysAgo(1)).create(actor, failed, yes);
  await server.db.run("UPDATE invitations SET state='rejected', attempts=5, failure_reason='unavailable' WHERE id=$1", [id]);
}
const role = (db, days, target, before, after) => db.run("INSERT INTO role_audit (actor_id,target_id,previous_role,new_role,confirmed_at) VALUES ($1,$2,$3,$4,$5)", [OWNER, target, before, after, daysAgo(days)()]);

export async function agencyAdmin(server, ids) {
  const { db } = server, map = (days) => new IdentityMap({ db, now: daysAgo(days) });
  // Everybody has their account but Eva, who still comes in with that of Plane.
  for (const [key, id] of Object.entries(ids)) if (key !== "eva") {
    const subject = randomUUID();
    await map(40).linkPlaneUser(issuer, subject, id, OWNER);
    await map(1).resolve(issuer, subject);
  }
  // Somebody who left.
  const gone = "00000000-0000-4000-8000-000000000190";
  await server.roleStore.seen({ id: gone, display_name: "Iván Soto", is_guest: false });
  await db.run("INSERT INTO role_assignments VALUES ($1,'paid',$2,0)", [gone, OWNER]);
  await map(40).linkPlaneUser(issuer, randomUUID(), gone, OWNER);
  await map(6).setStatus(gone, "disabled", OWNER);
  // Somebody whose account of Plane was joined and who has not come in yet: only Plane knows their name.
  await map(9).adopt(issuer, randomUUID(), JOINED, "ejemplo-1", OWNER);
  await invited(server, { nombre: "Nora Vega", correo: "nora.vega@ejemplo.example", role: "studio" }, { nombre: "Hugo Marín", correo: "hugo.marin@ejemplo.example", role: "accounts" });
  await db.run("INSERT INTO profiles VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [ids.paz, JSON.stringify({ proposed_role: "accounts", proposed_department: "accounts" }), Date.now() - DAY]);
  const agents = [["ag_" + "a".repeat(20), "Informe semanal", "active"], ["ag_" + "b".repeat(20), "Avisos de gasto", "paused"]];
  for (const agent of agents) await db.run("INSERT INTO agent_subjects VALUES ($1,$2,$3)", agent);
  const clients = (await db.query("SELECT id FROM oiksys_clients ORDER BY created_at, id")).map((client) => client.id), me = { id: OWNER, is_owner: true, can_manage_roles: true, role: "admin" };
  const permits = server.permisosStore, today = permits.now;
  const permit = async (days, changes) => {
    permits.now = daysAgo(days);
    const { status, body } = await permits.update(me, { version: await permits.version(), changes }, async () => me).finally(() => { permits.now = today; });
    if (status !== 200) throw new Error("The example could not give its permissions: " + JSON.stringify(body));
  };
  // Of the three reasons somebody sees something: their role, something only theirs, and something taken from them.
  await permit(33, [{ kind: "rol", role: "studio", app: "mcp", action: "leer", clients: "*" }, { kind: "rol", role: "accounts", app: "mcp", action: "leer", clients: "*" }, { kind: "agente", agent_id: agents[0][0], app: "anuncios", action: "leer", clients: clients.slice(0, 2) }]);
  await permit(7, [{ kind: "persona", user_id: ids.marta, app: "mcp", action: "leer", clients: [] }, { kind: "persona", user_id: ids.luis, app: "tableros", action: "editar", clients: clients.slice(0, 1) }]);
  await role(db, 12, ids.bea, "paid", "accounts"); await role(db, 36, ids.marta, null, "studio");
  // One phone in use, and one that waits for its person to say yes in Mi perfil.
  const phones = new WhatsAppBindings(db, whatsapp.key, daysAgo(3)), phone = await phones.enroll(ids.luis, OWNER, "+34600000021", yes), asks = await phones.enroll(OWNER, ids.luis, "+34600004821", yes);
  await phones.confirm(ids.luis, OWNER, phone.binding_id, 1, yes); await phones.optIn(ids.luis, phone.binding_id, 2, yes);
  await phones.confirm(OWNER, ids.luis, asks.binding_id, 1, yes);
  const tokens = createPersonalTokens(db), token = await tokens.create(ids.luis, { hours: 8 });
  await tokens.auditUse({ id: token.id, prefix: token.prefix, person_id: ids.luis }, "clientes.listar@1", 200);
  await createPersonalTokens(db, daysAgo(2)).create(ANA, { hours: 4 });
  const before = createPersonalTokens(db, daysAgo(4)), used = await before.create(OWNER);
  await before.auditUse({ id: used.id, prefix: used.prefix, person_id: OWNER }, "bff.my-clients", 200);
  await new JevStore(db).save({ schema_version: "oiksys.jev-estado.v1", generado_en: new Date(atWork(Date.now() - 3 * 3600_000)).toISOString(), pasada: { id: "ejemplo-1", perfil: "ejemplo" }, ajustes: { origen: "bff", imagenes: true, fotogramas: false },
    presupuestos: [{ id: "mensual", gastado_nano: 41.2e9, limite_nano: 60e9, techo_nano: 100e9 }, { id: "visual_mensual", gastado_nano: 17.1e9, limite_nano: 20e9, techo_nano: 40e9 }, { id: "visual_diario", gastado_nano: 0.6e9, limite_nano: 1e9, techo_nano: 2e9 }],
    experimentos: [{ id: "fotogramas", gastado_nano: 0, techo_nano: 5e9 }], resultado: { estado: "ok", clientes: 5, agotadas: 0, fallidas: 0 } });
}
export async function workshopAdmin(server) {
  await invited(server, { nombre: "Irene Olmo", correo: "irene.olmo@veta.example", role: "carpentry" });
  await role(server.db, 8, ANA, null, "carpentry");
}

// The departures of Plane (oiksys-team.bajas.v1), as their module answers: prepared, sent and checked, or cancelled.
const departures = new Map();
function departure(path, method, body, me) {
  const answer = (row) => (row ? [200, { schema_version: "oiksys-team.baja.v1", baja: row }] : [404, { error: { code: "not_found" } }]);
  if (path === "" && method === "GET") return [200, { schema_version: "oiksys-team.bajas.v1", bajas: [...departures.values()] }];
  if (path === "" && method === "POST") { const row = { id: randomUUID(), persona: body?.user_id, actor: me, estado: "preparada" }; departures.set(row.id, row); return answer(row); }
  const [, id, what] = /^\/([0-9a-f-]+)\/(confirmar|cancelar|reintentar|comprobar|recuperada)$/.exec(path) ?? [], row = departures.get(id);
  if (row) row.estado = what === "cancelar" ? "cancelada" : what === "recuperada" ? "resuelta" : "hecha";
  return answer(row);
}

/**
 * What goes before the portal: the departures, and the ways a write can fail when the strip of the proposal asks for
 * them. A lost answer is a write that was made: the page has to find out by reading.
 */
export const adminRoutes = ({ transport, base, down = () => false }) => async (req, res, url) => {
  const write = req.method !== "GET", departing = url.pathname.startsWith("/api/equipo/v1/bajas"), failure = write && transport.failure(req);
  // The module of the agents is not in this repository: in the example nobody creates them from the portal.
  if (url.pathname === "/api/agentes/v2/catalogue") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ actions: { crear: false, contexto: false, administrar: false } })); return true; }
  if (!departing && !(failure && failure !== "ok" && /^\/api\/admin\/(?!client-registry)/.test(url.pathname))) return false;
  const json = (status, body) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); return true; };
  if (departing && down()) return json(503, { error: { code: "module_unavailable" } });
  const versioned = /\/(permisos|access|config)$/.test(url.pathname);
  if (failure === "403") return json(403, { error: { code: "forbidden" } });
  if (failure === "503") return json(503, { error: { code: "request_failed" } });
  if (failure === "409" && versioned) return json(409, { error: "version_conflict" });
  if (!departing && failure === "409") return false;
  if (!departing) { await transport.forward(req, base); res.destroy(); return true; }
  const response = await fetch(base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } }), session = response.ok ? await response.json() : null;
  if (!session?.user.can_manage_roles || (write && req.headers["x-csrf-token"] !== session.csrf_token)) return json(session ? 403 : 401, { error: { code: "forbidden" } });
  let text = ""; for await (const chunk of req) text += chunk;
  return json(...departure(url.pathname.slice("/api/equipo/v1/bajas".length), req.method, text ? JSON.parse(text) : null, session.user.id));
};
