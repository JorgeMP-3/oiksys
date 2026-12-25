// What the two invented companies answer about the work of a person: the reads Inicio and Clientes are drawn from, and
// what nobody has built yet (docs/contracts/oiksys-work-v1.md). It is only for the examples. Everything is kept in memory
// and shared by whoever opens the example, dates are counted from today, and `restart()` leaves it as at the beginning.
import { randomUUID } from "node:crypto";

const ZONE = "Europe/Madrid", DAY_MS = 86400_000;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const agent = (letter) => "ag_" + letter.repeat(20);
export const PEOPLE = {
  agency: [["olga", "Olga Ejemplo"], ["ana", "Ana Ejemplo"], ["luis", "Luis Pardo"], ["marta", "Marta Gil"]],
  workshop: [["lucia", "Lucía Roble"], ["mateo", "Mateo Lino"]],
};

// `due` is counted in days from today and `ago` in hours before now, so the examples never look old.
const START = {
  agency: (client) => ({
    tasks: [
      { id: "t1", title: "Revisar el presupuesto de diciembre con Cuentas", client: client(1), due: -2, who: "olga", text: "El gasto va por delante del mes. Hay que decidir con Cuentas si se amplía o se frena." },
      { id: "t2", title: "Subir a Meta las piezas de Brisa Line", client: client(0), due: 0, who: "olga", text: "Estudio las aprobó ayer y la campaña empieza el lunes." },
      { id: "t3", title: "Entregar el carrusel de renting de Lumen", client: client(2), due: 1, who: "olga", text: "Son cuatro tarjetas. La última lleva los legales." },
      { id: "t4", title: "Preparar el informe del mes", client: client(3), due: 2, who: "olga", text: "Lo pide el cliente antes de la reunión." },
      { id: "t5", title: "Empezar el vídeo de entrega inmediata", client: client(0), due: 12, who: "olga", text: "El guion ya está aprobado." },
    ],
    pieces: [
      { n: 1, name: "Carrusel Brisa Line 239 €", format: "1080 × 1350", client: client(0), author: "marta", ago: 20, preview: { src: "/pieces/brisa-line.webp", width: 1080, height: 1350 }, note: "Primera versión, con la oferta de enero.", state: "review" },
      { n: 2, name: "Vídeo testimonio de taller", format: "1080 × 1920", client: client(1), author: "marta", ago: 27, preview: { src: "/pieces/taller.webp", width: 1080, height: 1920 }, note: "Dura 18 segundos. Los subtítulos van incrustados.", state: "review" },
      { n: 3, name: "Banner de renting Lumen", format: "1200 × 628", client: client(2), author: "olga", ago: 30, preview: { src: "/pieces/lumen-renting.webp", width: 1200, height: 628 }, note: "", state: "review" },
      { n: 4, name: "Carrusel Nova de invierno", format: "1080 × 1350", client: client(0), author: "luis", due: 5, state: "doing" },
      { n: 5, name: "Vídeo de entrega inmediata", format: "1080 × 1920", client: client(0), author: "marta", due: -3, state: "doing" },
      { n: 6, name: "Historia de seminuevos", format: "1080 × 1920", client: client(1), author: "luis", due: 9, state: "todo" },
    ],
    conversations: [
      { id: "rcp_1", channel: "whatsapp", title: "«Quiero la oferta del mes»", text: "Hola, buenos días. He visto el anuncio del Brisa y quiero la oferta del mes. ¿Sigue en pie si paso el sábado?", from: "Teléfono acabado en 123", client: null, ago: 2 },
      { id: "rcp_2", channel: "email", title: "Cambio en el vídeo de taller", text: "Nos gustaría cambiar la música del cierre por algo más tranquilo. El resto nos parece perfecto.", from: "cliente@ejemplo.invalid", client: client(1), ago: 28 },
    ],
    notices: [
      { id: "n1", kind: "mention", who: "marta", piece: "Carrusel Nova de invierno", client: client(0), text: "¿Lo dejamos en tres tarjetas o metemos la cuarta con los legales?", ago: 1 },
      { id: "n2", kind: "state", who: "luis", piece: "Vídeo testimonio de taller", value: "En revisión", client: client(1), text: "", ago: 4 },
      { id: "n3", kind: "comment", who: "marta", piece: "Banner de renting Lumen", client: client(2), text: "Ya está con el logotipo nuevo.", ago: 50, read: true },
    ],
    agents: [{ id: uuid(901), agent: ["Agente de informes", agent("a")], title: "El resumen de la semana está listo", body: "Cinco clientes. El coste por contacto baja en tres y sube en Concesionario Norte.", ago: 6, link: "/next/resultados/" }],
    offers: [{ id: "o1", name: "Oferta Nébula Nova", client: client(0), state: "vencida", ads: ["Nova, imagen con precio", "Nova, vídeo corto", "Nova, carrusel"] }],
    alerts: [{ ad: "Entrega inmediata, carrusel", client: client(0), value: "la misma persona lo ha visto 4 veces" }, { ad: "Financiación al 0 %", client: client(1), value: "el contacto cuesta el doble que hace un mes" }],
    todos: null,
  }),
  workshop: (client) => ({
    tasks: [], pieces: [], conversations: null, notices: [], offers: [], alerts: [],
    agents: null,
    todos: [
      { id: "d1", title: "Llamar al proveedor de herrajes", client: null, due: -1, who: "lucia", text: "Faltan las bisagras de la puerta de la librería." },
      { id: "d2", title: "Entregar la barra", client: client(1), due: 0, who: "lucia", text: "Llevar también los dos soportes y el aceite." },
      { id: "d3", title: "Pedir el listón de roble", client: client(0), due: 2, who: "mateo", text: "Doce metros, de 40 × 20." },
      { id: "d4", title: "Medir las balconeras", client: client(2), due: null, who: "lucia", text: "Son seis. La última hace esquina." },
    ],
  }),
};

const PHASE = { doing: "producing", todo: "briefing" };

/**
 * @param {{ company: "agency" | "workshop", clients: { id: string, name: string, plane?: string | null }[], me?: string }} o
 *   clients: those of the example, with the identifiers its registry gave them; me: who opens it (PEOPLE).
 * @returns {{ answer: (method: string, url: URL, body?: any) => [number, any] | null, restart: () => void }}
 */
export function workDemo({ company, clients, me = PEOPLE[company][0][0], now = () => new Date() }) {
  const client = (i) => (clients[i] ? { id: clients[i].id, name: clients[i].name } : null);
  const people = new Map(PEOPLE[company]), person = (id) => (id && people.has(id) ? { id, display_name: people.get(id) } : null);
  let world, later;
  const restart = () => { world = START[company](client); later = new Map(); for (const kind of Object.values(world)) for (const item of kind ?? []) item.revision = 1; };
  restart();
  const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now());
  const day = (offset) => (typeof offset === "number" ? new Date(Date.parse(today() + "T12:00:00Z") + offset * DAY_MS).toISOString().slice(0, 10) : offset ?? null);
  const ago = (hours) => new Date(now().getTime() - hours * 3600_000).toISOString();
  const link = (kind, id) => `/demo/${kind}/${id}/`, projectOf = (one) => clients.find((own) => own.id === one?.id)?.plane ?? null;
  const work = (own) => ({ schema_version: "oiksys-work.v1", ...own }), error = (status, code, more = {}) => [status, { error: { code, ...more } }];
  const todo = (one) => ({ id: one.id, title: one.title, note: one.text ?? "", due: day(one.due), client: one.client, assignee: one.who ? { id: one.who, name: people.get(one.who) } : null, done: Boolean(one.done), revision: one.revision, can: ["done", "assign"] });

  const READS = {
    "/api/sections/plan": () => ({ schema_version: "nexo-plan.v1", timezone: ZONE, day: today(), state: "available", more: false, sources: { hoy: { state: "available" } },
      items: world.tasks.filter((one) => !one.done && one.who === me).map((one) => ({ id: one.id, revision: one.revision, can: ["done", "assign"], title: one.title, reason: one.text, date: day(one.due), client: one.client, assignees: [person(one.who)], href: link("browse", one.id), urgent: false, scope: "own", source: { section: "hoy" } })) }),
    "/api/sections/studio": (query) => {
      const own = world.pieces.filter((one) => !query.has("project_id") || projectOf(one.client) === query.get("project_id"));
      const piece = (one) => ({ work_item: { id: `p${one.n}`, name: one.name, href: link("browse", `p${one.n}`) }, project: { id: projectOf(one.client), name: one.client?.name }, client: one.client, format: one.format, due_date: day(one.due), assignees: [person(one.author)] });
      return { schema_version: "nexo-estudio.v1", performance: [], next_cursor: {}, pending: own.filter((one) => PHASE[one.state]).map((one) => ({ ...piece(one), phase: PHASE[one.state], kind: "design" })),
        to_review: own.filter((one) => one.state === "review").map((one) => ({ ...piece(one), what: "format", note: one.note, author: person(one.author), since: ago(one.ago), preview: one.preview, can: one.author === me ? [] : ["approve", "changes"], ...(one.author === me ? { blocked: "author" } : {}),
          approval: { project_id: uuid(1), work_item_id: uuid(100 + one.n), execution_id: uuid(one.n), expected_review_version: 0, expected_issue_revision: "2026-12-01T00:00:00Z", artifact_sha256: "a".repeat(64) } })) };
    },
    "/api/sections/notifications": () => ({ schema_version: "nexo-notificaciones.v1", workspace_slug: "demo", href: "/demo/notifications/", unread: { total: world.notices.filter((one) => !one.read).length, mentions: 0 },
      items: world.notices.map((one) => ({ id: one.id, created_at: ago(one.ago), read: Boolean(one.read), can: ["seen"], kind: one.kind, value: one.value, text: one.text, actor: person(one.who), work_item: { key: one.id.toUpperCase(), name: one.piece, href: link("browse", one.id) }, client: one.client, project: { name: one.client?.name } })) }),
    "/api/reception/v1/summary": () => world.conversations && ({ schema_version: "oiksys.reception.summary.v1", pending_total: world.conversations.filter((one) => !one.done).length, next_cursor: null,
      items: world.conversations.filter((one) => !one.done).map((one) => ({ id: one.id, channel: one.channel, title: one.title, text: one.text, sender_display: one.from, client_name: one.client?.name ?? null, unassigned: !one.client, last_message_at: ago(one.ago), href: null })) }),
    "/api/agentes/v2/notices": () => world.agents && ({ schema_version: "oiksys.agents.v2", unread: world.agents.filter((one) => !one.read).length,
      notices: world.agents.map((one) => ({ id: one.id, agent_id: one.agent[1], agent_name: one.agent[0], title: one.title, body: one.body, read: Boolean(one.read), created_at: ago(one.ago), link: one.link })) }),
    "/api/sections/paid": () => ({ schema_version: "nexo-paid.v1", ready_to_publish: { items: [] }, stats: { items: [] }, next_cursor: {},
      alerts: { items: world.alerts.map((one) => ({ ad: { name: one.ad }, client: one.client, verdict: "vigilar", value: one.value })) },
      offer_alerts: { items: world.offers.map((one) => ({ work_item: { id: one.id, name: one.name }, client: one.client, state: one.state, active_ads: one.ads.length, ads: one.ads.map((name) => ({ name })) })) } }),
    "/api/work/v1/todos": (query) => world.todos && work({ items: world.todos.filter((one) => !one.done && (!query.has("client") || one.client?.id === query.get("client"))).map(todo) }),
    "/api/work/v1/later": () => work({ items: [...later.values()].map((one) => ({ ...one, until: day(one.until) })) }),
    "/api/work/v1/people": () => work({ people: PEOPLE[company].map(([id, name]) => ({ id, name })) }),
  };
  // Without Plane there are no sections, and without Reception, no conversations: those routes do not exist there.
  const absent = (path) => company === "workshop" && path.startsWith("/api/sections/");

  const LISTS = { tasks: () => world.tasks, todos: () => world.todos, notifications: () => world.notices, reception: () => world.conversations, pieces: () => world.pieces, agents: () => world.agents };
  const found = (source, id) => LISTS[source]?.()?.find((one) => (source === "pieces" ? uuid(one.n) : one.id) === id) ?? null;
  function change(source, id, action, body) {
    // What was put off can be anything a person sees: only its name is kept.
    if (action === "later") {
      const key = `${source}:${id}`;
      if (body?.until) later.set(key, { source, id, until: body.until }); else later.delete(key);
      return [200, work({ id })];
    }
    const one = found(source, id);
    if (!one) return error(404, "not_found");
    if (body?.revision != null && body.revision !== one.revision) return [409, { ...error(409, "changed", { by: people.get("luis") ?? people.get("mateo") })[1], item: { title: one.title, due: day(one.due), revision: one.revision, people: one.who ? [{ id: one.who, name: people.get(one.who) }] : [] } }];
    if (action === "done") one.done = body.done !== false;
    else if (action === "seen") one.read = one.done = body.seen !== false;
    else if (action === "assign" && people.has(body?.person_id)) one.who = body.person_id;
    else if (action === "classify" && clients.some((own) => own.id === body?.client_id)) { one.client = client(clients.findIndex((own) => own.id === body.client_id)); one.done = true; }
    else if (action === "changes" && String(body?.text ?? "").trim()) one.state = "doing";
    else return error(422, "invalid_request");
    if (action === "seen" && source === "notifications") one.done = false;
    one.revision++;
    return [200, work({ id, revision: one.revision })];
  }

  function answer(method, url, body) {
    const path = url.pathname;
    if (method === "GET") {
      if (!READS[path] || absent(path)) return absent(path) ? error(404, "not_found") : null;
      const value = READS[path](url.searchParams);
      return value ? [200, value] : error(404, "not_found");
    }
    if (method !== "POST") return null;
    if (path === "/api/sections/studio/format-approvals") return [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map(({ execution_id }) => {
      const one = found("pieces", execution_id), no = (code) => ({ execution_id, status: "failed", error: { code, status: 403 } });
      if (!one || one.state !== "review") return no("not_found");
      if (one.author === me) return no("author_cannot_approve");
      one.state = "approved";
      return { execution_id, status: "approved", review_version: 1 };
    }) }];
    const read = /^\/api\/agentes\/v2\/notices\/([\w-]+)\/read$/.exec(path);
    if (read) { const one = found("agents", read[1]); if (!one) return error(404, "not_found"); one.read = true; return [200, { id: one.id, read: true }]; }
    if (path === "/api/work/v1/todos") {
      const title = String(body?.title ?? "").trim();
      if (!world.todos) return error(404, "not_found");
      if (!title || title.length > 200) return error(422, "invalid_request");
      const at = clients.findIndex((own) => own.id === body.client_id), one = { id: randomUUID(), title, text: "", client: at < 0 ? null : client(at), due: body.due || null, who: people.has(body.assignee_id) ? body.assignee_id : null, revision: 1 };
      world.todos.push(one);
      return [201, work({ item: todo(one) })];
    }
    const own = /^\/api\/work\/v1\/(\w+)\/([^/]+)\/(done|seen|assign|classify|changes|later)$/.exec(path);
    return own ? change(own[1], decodeURIComponent(own[2]), own[3], body) : null;
  }
  return { answer, restart };
}
