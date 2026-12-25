// What the invented agency answers about the work of a person: the reads Inicio and Clientes are drawn from, in the shape
// their owners give them today. It is only for the examples. Everything is kept in memory and shared by whoever opens the
// example. Dates are counted from today.
import { approvalRequest } from "../src/format-approvals.mjs";

const ZONE = "Europe/Madrid", DAY_MS = 86400_000;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const agent = (letter) => "ag_" + letter.repeat(20), conversation = (letter) => "rcp_" + letter.repeat(26);
export const PEOPLE = {
  agency: [["olga", "Olga Ejemplo"], ["ana", "Ana Ejemplo"], ["luis", "Luis Pardo"], ["marta", "Marta Gil"], ["eva", "Eva Cano"], ["bea", "Bea Ejemplo"], ["leon", "León Gil"], ["paz", "Paz Ríos"]],
  workshop: [["lucia", "Lucía Roble"], ["mateo", "Mateo Lino"]],
};

// `due` is counted in days from today and `ago` in hours before now, so the example never looks old. The workshop has none
// of the applications that would answer.
const START = {
  agency: (client) => ({
    tasks: [
      { id: "t1", title: "Revisar el presupuesto de diciembre con Cuentas", client: client(1), due: -2, who: "olga", text: "El gasto va por delante del mes. Hay que decidir con Cuentas si se amplía o se frena." },
      { id: "t2", title: "Subir a Meta las piezas de la escapada Salina", client: client(0), due: 0, who: "olga", text: "Estudio las aprobó ayer y la campaña empieza el lunes." },
      { id: "t3", title: "Entregar el carrusel de desayunos de equipo", client: client(2), due: 1, who: "olga", text: "Son cuatro tarjetas. La última explica cómo pedir pan sin gluten." },
      { id: "t4", title: "Preparar el informe de matrículas del mes", client: client(3), due: 2, who: "olga", text: "Lo pide el cliente antes de la reunión." },
      { id: "t5", title: "Empezar el vídeo de la suite Mirador", client: client(0), due: 12, who: "olga", text: "El guion ya está aprobado." },
    ],
    pieces: [
      { n: 1, name: "Carrusel Escapada Salina 239 €", format: "1080 × 1350", client: client(0), author: "marta", ago: 20, note: "Primera versión, con la oferta de enero.", state: "review" },
      { n: 2, name: "Vídeo de Elena en la óptica", format: "1080 × 1920", client: client(1), author: "marta", ago: 27, note: "Dura 18 segundos. Los subtítulos van incrustados.", state: "review" },
      { n: 3, name: "Banner de desayunos de equipo", format: "1200 × 628", client: client(2), author: "olga", ago: 30, note: "", state: "review" },
      { n: 4, name: "Carrusel Dunas de invierno", format: "1080 × 1350", client: client(0), author: "luis", due: 5, state: "doing" },
      { n: 5, name: "Vídeo de la terraza al amanecer", format: "1080 × 1920", client: client(0), author: "marta", due: -3, state: "doing" },
      { n: 6, name: "Historia de monturas infantiles", format: "1080 × 1920", client: client(1), author: "luis", due: 9, state: "todo" },
    ],
    conversations: [
      { id: conversation("a"), channel: "whatsapp", title: "«¿Quedan plazas para la escapada Salina?»", text: "Hola. He visto la escapada Salina de 239 € para dos. ¿Queda alguna habitación para el segundo fin de semana de enero?", from: "Teléfono acabado en 123", client: null, ago: 2 },
      { id: conversation("b"), channel: "email", title: "Cambio en el vídeo de Elena", text: "Nos gustaría cambiar la música del cierre por algo más tranquilo. El resto nos parece perfecto.", from: "carmen.soler@correo.example", client: client(1), ago: 28 },
    ],
    notices: [
      { id: "n1", kind: "mention", who: "marta", piece: "Carrusel Dunas de invierno", client: client(0), text: "¿Lo dejamos en tres tarjetas o añadimos una cuarta con el desayuno?", ago: 1 },
      { id: "n2", kind: "state", who: "luis", piece: "Vídeo de Elena en la óptica", value: "En revisión", client: client(1), text: "", ago: 4 },
      { id: "n3", kind: "comment", who: "marta", piece: "Banner de desayunos de equipo", client: client(2), text: "Ya está con el logotipo nuevo.", ago: 50, read: true },
    ],
    agents: [{ id: uuid(901), agent: ["Agente de informes", agent("a")], title: "El resumen de la semana está listo", body: "Puedes consultar el coste por contacto de tus campañas.", ago: 6, link: "/next/resultados/" }],
    offers: [{ id: "o1", name: "Oferta de la habitación Albor", client: client(0), state: "vencida", ads: ["Albor, imagen con precio", "Albor, vídeo corto", "Albor, carrusel"] }],
    alerts: [{ ad: "Salida tardía, carrusel", client: client(0), value: "la misma persona lo ha visto 4 veces" }, { ad: "Segunda montura gratis", client: client(1), value: "el contacto cuesta el doble que hace un mes" }],
  }),
  workshop: () => ({}),
};

const PHASE = { doing: "producing", todo: "briefing" };
const ROUTES = {
  "/api/sections/plan": "tasks", "/api/sections/studio": "pieces", "/api/sections/paid": "signals",
  "/api/sections/notifications": "notifications", "/api/reception/v1/summary": "reception", "/api/agentes/v2/notices": "agents",
};

// The company shares its work. A request brings the signed-in person, today's visible clients and allowed sources.
// Cast the short names in the fixtures to the very same IDs the session and the directory return.
export function workDemo({ company, clients, me: first = PEOPLE[company][0][0], now = () => new Date(), ids = {} }) {
  const people = new Map(PEOPLE[company].map(([key, name]) => [ids[key] ?? key, name]));
  const person = id => people.has(id) ? { id, display_name: people.get(id) } : null;
  const world = START[company](i => clients[i]?.id ?? null), seen = new Set();
  for (const kind of Object.values(world)) for (const item of kind) for (const key of ["who", "author"]) if (item[key]) item[key] = ids[item[key]] ?? item[key];
  const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now());
  const day = (offset) => (typeof offset === "number" ? new Date(Date.parse(today() + "T12:00:00Z") + offset * DAY_MS).toISOString().slice(0, 10) : null);
  const ago = (hours) => new Date(now().getTime() - hours * 3600_000).toISOString();
  const link = (kind, id) => `/demo/${kind}/${id}/`;
  const error = (status, code) => [status, { error: { code } }];
  const sources = company === "agency" ? Object.values(ROUTES) : [];
  function answer(method, url, body, context = {}) {
    const { me = first, visible = clients, allowed = sources, approve = true, results = true } = context;
    const directory = new Map(visible.map(c => [c.id, c]));
    const client = id => directory.has(id) ? { id, name: directory.get(id).name } : null;
    const projectOf = id => directory.get(id)?.plane_project_id ?? directory.get(id)?.plane ?? null;
    // What Plane keeps is of the projects the person is in: seeing the client in Anuncios is not enough.
    const inPlane = one => !one.client || !context.projects || context.projects.has(projectOf(one.client));
    const mine = list => (world[list] ?? []).filter(one => (!one.client || directory.has(one.client)) && (!["pieces", "notices", "offers"].includes(list) || inPlane(one)));
    const path = url.pathname, query = url.searchParams;
    const refused = source => !sources.includes(source) ? error(404, "not_found") : allowed.includes(source) ? null : error(403, "forbidden");
    const route = ROUTES[path];
    if (method === "GET" && route) {
      if (refused(route)) return refused(route);
      if (route === "tasks") return [200, { schema_version: "nexo-plan.v1", timezone: ZONE, day: today(), state: "available", more: false,
        sources: { hoy: { state: "available" } }, items: mine("tasks").filter(one => one.who === me).map(one => ({
          id: one.id, title: one.title, reason: one.text, date: day(one.due), client: client(one.client), assignees: [person(one.who)],
          href: link("browse", one.id), urgent: false, scope: "own", source: { section: "hoy" },
        })) }];
      if (route === "pieces") {
        const own = mine("pieces").filter(one => !query.has("project_id") || projectOf(one.client) === query.get("project_id"));
        const piece = one => ({ work_item: { id: `p${one.n}`, name: one.name, href: link("browse", `p${one.n}`) },
          project: { id: projectOf(one.client), name: client(one.client)?.name }, client: client(one.client),
          format: one.format, due_date: day(one.due), assignees: [person(one.author)] });
        return [200, { schema_version: "nexo-estudio.v1", performance: [], next_cursor: {},
          pending: own.filter(one => PHASE[one.state]).map(one => ({ ...piece(one), phase: PHASE[one.state], kind: "design" })),
          to_review: own.filter(one => one.state === "review").map(one => ({
            ...piece(one), what: "format", note: one.note, author: person(one.author), since: ago(one.ago), ...(approve ? { approval: approval(one) } : {}),
          })) }];
      }
      if (route === "notifications") {
        const items = mine("notices").map(one => ({ id: one.id, created_at: ago(one.ago), read: Boolean(one.read),
          kind: one.kind, value: one.value, text: one.text, actor: person(one.who),
          work_item: { key: one.id.toUpperCase(), name: one.piece, href: link("browse", one.id) },
          client: client(one.client), project: { name: client(one.client)?.name } })), unread = items.filter(item => !item.read);
        return [200, { schema_version: "nexo-notificaciones.v1", workspace_slug: "demo", href: "/demo/notifications/",
          unread: { total: unread.length, mentions: unread.filter(item => item.kind === "mention").length }, items }];
      }
      if (route === "reception") {
        const items = mine("conversations").map(one => ({ id: one.id, channel: one.channel, title: one.title, text: one.text, sender_display: one.from,
          client_name: client(one.client)?.name ?? null, unassigned: !one.client, last_message_at: ago(one.ago), href: "/reception/#" + one.id }));
        return [200, { schema_version: "oiksys.reception.summary.v1", pending_total: items.length, next_cursor: null, items }];
      }
      if (route === "agents") {
        const notices = world.agents.map(one => ({ id: one.id, agent_id: one.agent[1], agent_name: one.agent[0],
          title: one.title, body: one.body, read: seen.has(me + one.id), created_at: ago(one.ago), link: results ? one.link : null }));
        return [200, { schema_version: "oiksys.agents.v2", unread: notices.filter(one => !one.read).length, notices }];
      }
      return [200, { schema_version: "nexo-paid.v1", ready_to_publish: { items: [] }, stats: { items: [] }, next_cursor: {},
        alerts: { items: mine("alerts").map(one => ({ ad: { name: one.ad }, client: client(one.client), verdict: "vigilar", value: one.value })) },
        offer_alerts: { items: mine("offers").map(one => ({ work_item: { id: one.id, name: one.name },
          client: client(one.client), state: one.state, active_ads: one.ads.length, ads: one.ads.map(name => ({ name })) })) } }];
    }
    function approval(one) {
      return { project_id: projectOf(one.client) ?? uuid(1), work_item_id: uuid(100 + one.n),
        execution_id: uuid(one.n), expected_review_version: 0, expected_issue_revision: "2026-12-01T00:00:00Z", artifact_sha256: "a".repeat(64) };
    }
    if (method === "POST" && path === "/api/sections/studio/format-approvals") {
      if (refused("pieces")) return refused("pieces");
      if (!approve) return error(403, "forbidden");
      try { approvalRequest(body, "demo"); } catch { return error(422, "invalid_request"); }
      return [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map(item => {
        const { execution_id } = item, one = mine("pieces").find(piece => uuid(piece.n) === execution_id);
        const no = (code, status) => ({ execution_id, status: "failed", error: { code, status } });
        if (!one) return no("not_found", 404);
        if (one.author === me) return no("author_cannot_approve", 403);
        if (one.state !== "review" || Object.entries(approval(one)).some(([key, expected]) => item[key] !== expected)) return no("changed", 409);
        one.state = "approved";
        return { execution_id, status: "approved", review_version: 1 };
      }) }];
    }
    const read = method === "POST" && /^\/api\/agentes\/v2\/notices\/([\w-]+)\/read$/.exec(path)?.[1];
    if (!read) return null;
    if (refused("agents")) return refused("agents");
    if (!world.agents.some(one => one.id === read)) return error(404, "not_found");
    seen.add(me + read);
    return [200, { id: read, read: true }];
  }
  return { answer };
}
