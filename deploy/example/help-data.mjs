// What the invented companies answer about the problems people tell. In the agency it is the module Incidencias
// (/api/issues/*), which is not in this repository, with the answers it gives; in the workshop, what OikSys would do by
// itself. Three things do not exist today in the module and are only here, and the page says so (es-help.js → needs):
// that a person reads what they told, the reply, and closing a problem from OikSys. Kept in memory until it stops.
import { onWorkday } from "../calendar.mjs";

const AGENCY = { portal: "empresa-ejemplo/portal", plane: "empresa-ejemplo/plane" }, WORKSHOP = "taller-ejemplo/portal";
// What is told now has its own time; what was told before, one of work.
const ago = (hours) => new Date(hours ? onWorkday(Date.now() - hours * 3_600_000) : Date.now()).toISOString();
const foot = (name, id) => `\n\n---\nCreada desde OikSys por ${name} · ${id}.`;

/**
 * @param {"agency" | "workshop" | "clinic"} company
 * @param {Record<string, { id: string, name: string }>} people  by a short name: in the agency ana, luis and marta; in the workshop lucia and mateo
 */
export function helpDesk(company, people, repository = WORKSHOP) {
  const agency = company === "agency", repos = agency ? Object.values(AGENCY) : [repository];
  let last = 40;
  const one = (repo, number, title, state, who, hours, text, reply = null) => ({ repo, number, title, state, who, updatedAt: ago(hours), text, reply });
  const { ana, luis, marta, lucia, mateo } = people;
  const problems = agency ? [
    one(AGENCY.plane, 31, "Al mover una columna, vuelve a su sitio", "open", ana, 3, "Muevo «En curso» a la izquierda, recargo y está donde antes.\n\n## Pasos\n\n1. Abrir el tablero de Concesionario Norte\n2. Mover «En curso»\n3. Recargar"),
    one(AGENCY.portal, 28, "No encuentro el informe del mes pasado", "open", luis, 26, "Lo abrí el lunes y ahora no lo veo en Resultados."),
    one(AGENCY.portal, 33, "El correo de un aviso me llega dos veces", "open", marta, 1, "Desde el martes."),
    one(AGENCY.portal, 7, "Falta el botón de exportar en Resultados", "closed", ana, 50, "Lo necesito para la reunión de los lunes.", { by: "Luis Pardo", at: ago(50), text: "Ya está: en Resultados, arriba a la derecha, «Imprimir» lo guarda en PDF." }),
    one(AGENCY.portal, 5, "No puedo cambiar el nombre de un cliente", "closed", marta, 190, "Pone que no tengo permiso.", { by: "Olga Ejemplo", at: ago(190), text: "Solo lo cambia quien administra. Lo he cambiado yo." }),
  ] : company !== "workshop" ? [] : [
    one(WORKSHOP, 3, "La lista de cortes no me deja poner 82,25 cm", "open", mateo, 5, "Con un decimal, sí. Con dos, me pide que lo corrija."),
    one(WORKSHOP, 1, "No veo el Hostal Las Balconadas", "closed", mateo, 98, "En Clientes solo me sale la librería.", { by: lucia?.name, at: ago(98), text: "Es a propósito: ese lo llevo yo." }),
  ];
  // In the agency the module says who may tell and read; each one starts with what they told, but the last.
  const users = agency ? [[ana, repos], [luis, repos], [marta, [AGENCY.portal]]].map(([person, createRepos], i) => ({ id: person.id, label: person.name, active: true, createRepos, revision: i + 1,
    grants: problems.filter((item) => item.who === person && item.number !== 33).map(({ repo, number }) => ({ repo, number })) })) : [];
  const activity = agency ? [{ at: ago(1), action: "issue.created", actor: marta.id, repo: AGENCY.portal, number: 33 }, { at: ago(3), action: "issue.created", actor: ana.id, repo: AGENCY.plane, number: 31 }, { at: ago(50), action: "issue.grant", actor: luis.id, target: ana.id, repo: AGENCY.portal, number: 7 }] : [];
  const pending = agency ? [{ email: "antigua@example.com", motivo: "sin-entrada-plane", active: true, createRepos: [AGENCY.portal], grants: [] }] : [];
  const sent = new Map();

  /**
   * @param {string} path  after /api/issues/
   * @param {{ id: string, name: string, admin: boolean }} me  who asks
   * @param {string} [mode]  ok, vacio, admin, 401, 403, 503, or falla: the write does not arrive
   * @returns {[number, object]}
   */
  return function answer(path, query, body, me, mode = "ok") {
    if (["401", "403", "503"].includes(mode)) return [Number(mode), { error: mode === "403" ? "Tu cuenta no tiene acceso a Incidencias. Pide acceso al administrador." : "unavailable" }];
    const admin = me.admin || mode === "admin", empty = mode === "vacio", known = users.find((user) => user.id === me.id);
    const readable = empty ? [] : problems.filter((item) => admin || item.who.id === me.id || known?.grants.some((grant) => grant.repo === item.repo && grant.number === item.number)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const row = ({ repo, number, title, state, updatedAt, reply }) => ({ repo, number, title, state, updatedAt, ...(reply ? { reply } : {}) });
    const find = (repo, number) => readable.find((item) => item.repo === repo && item.number === Number(number));
    if (path === "me") return [200, { id: me.id, label: me.name, admin: admin && agency, createRepos: known && !known.active ? [] : known && !admin ? known.createRepos : repos, grants: readable.map(({ repo, number }) => ({ repo, number })) }];
    if (path === "issues") return [200, { items: readable.map(row), nextOffset: null }];
    if (path === "issue") {
      const item = find(query.get("repo"), query.get("number"));
      return item ? [200, { ...row(item), body: item.text + foot(item.who.name, item.who.id), ...(admin && item.state === "open" ? { actions: ["solve"] } : {}) }] : [404, { error: "No existe, o no puedes leerlo." }];
    }
    if (path === "create") {
      if (mode === "falla") return [502, { error: "GitHub no ha respondido. Vuelve a intentarlo en unos minutos." }];
      if (!repos.includes(body?.repo) || !body.title?.trim()) return [400, { error: "Falta el título." }];
      // The same request, sent again, is the same problem.
      if (!sent.has(body.requestId)) {
        const item = one(body.repo, ++last, body.title.trim().slice(0, 200), "open", { id: me.id, name: me.name }, 0, String(body.body ?? "").slice(0, 20_000));
        problems.push(item); sent.set(body.requestId, item);
        if (known) known.grants.push({ repo: item.repo, number: item.number });
        activity.unshift({ at: item.updatedAt, action: "issue.created", actor: me.id, repo: item.repo, number: item.number });
      }
      const { repo, number } = sent.get(body.requestId);
      return [200, { repo, number }];
    }
    if (!admin) return [403, { error: "Solo quien administra puede hacerlo." }];
    if (path === "close") {
      const item = find(body?.repo, body?.number);
      if (!item) return [404, { error: "No existe." }];
      Object.assign(item, { state: "closed", updatedAt: ago(0), reply: body.text?.trim() ? { by: me.name, at: ago(0), text: body.text.trim().slice(0, 2000) } : null });
      return [200, { ok: true }];
    }
    if (path === "admin") return [200, { users, repositories: repos, pending, requests: [], activity }];
    const user = users.find((entry) => entry.id === body?.id), say = (action, extra = {}) => activity.unshift({ at: ago(0), action, actor: me.id, target: body.id, ...extra });
    if (path === "admin/pending") { pending.splice(0, pending.length, ...pending.filter((entry) => entry.email !== body.email)); activity.unshift({ at: ago(0), action: "pending.dropped", actor: me.id, target: body.email }); return [200, { ok: true }]; }
    if (user && user.revision !== body.revision) return [409, { error: "Alguien lo ha cambiado antes." }];
    if (path === "admin/grant" && user) {
      user.grants = user.grants.filter((grant) => grant.repo !== body.repo || grant.number !== body.number).concat(body.allow ? [{ repo: body.repo, number: body.number }] : []);
      user.revision++; say(body.allow ? "issue.grant" : "issue.revoke", { repo: body.repo, number: body.number });
      return [200, { ok: true }];
    }
    if (path === "admin/user") {
      if (user) Object.assign(user, { active: body.active, createRepos: body.createRepos, revision: user.revision + 1 });
      else users.push({ id: body.id, label: body.label, active: false, createRepos: [], grants: [], revision: 1 });
      say("user.permissions");
      return [200, { ok: true }];
    }
    return [404, { error: "No existe." }];
  };
}

/** The answer to a request of the page, for whoever is signed in: the server of each example calls it with their session. */
export async function answerHelp(desk, req, res, url, session, mode) {
  const send = (status, body) => (res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body)), true);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!session?.user || session.user.is_guest) return send(session?.user ? 403 : 401, { error: "Sin acceso." });
  if (req.method !== "GET" && req.headers["x-csrf-token"] !== session.csrf_token) return send(403, { error: "forbidden" });
  let body = null;
  try { body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null; } catch { return send(400, { error: "invalid" }); }
  const { id, display_name: name, can_manage_roles: admin } = session.user;
  return send(...desk(url.pathname.slice("/api/issues/".length), url.searchParams, body, { id, name, admin: admin === true }, mode));
}
