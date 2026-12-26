// What the two invented companies answer about the work of a person: the reads Inicio and Clientes are drawn from, and
// what nobody has built yet (docs/contracts/oiksys-work-v1.md). It is only for the examples. Everything is kept in memory
// and shared by whoever opens the example, its days are counted from today, and `restart()` leaves it as at the beginning.
import { randomUUID } from "node:crypto";
import { onWorkday, workday } from "./calendar.mjs";
import { busyTasks } from "./example/busy-day.mjs";
import { approvalRequest } from "../src/format-approvals.mjs";
import { morePieces, readyPieces, studioAnswer, undoUntil } from "./example/pieces-data.mjs";
import { ALERTS, OFFERS } from "./example/results-data.mjs";

// What an example only plays at doing, by the names of es-work.js → needs: its page says it, and what needs one of them
// has dots. An installation writes no list. Only the to-dos of the agency are of the example: it has Plane.
export const SIMULATED = ["agents", "company", "dates", "figures", "plane", "preview", "problemOwn", "problemReply", "problemSolve", "problems",
  "reception", "toolClient", "undo", "until", "version", "websChanges"], IN_MEMORY = ["later", "todos"];

const ZONE = "Europe/Madrid", DAY_MS = 86400_000;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const agent = (letter) => "ag_" + letter.repeat(20);
export const PEOPLE = {
  agency: [["olga", "Olga Ejemplo"], ["ana", "Ana Ejemplo"], ["luis", "Luis Pardo"], ["marta", "Marta Gil"], ["eva", "Eva Cano"], ["bea", "Bea Ejemplo"], ["leon", "León Gil"], ["paz", "Paz Ríos"]],
  workshop: [["lucia", "Lucía Roble"], ["mateo", "Mateo Lino"]],
};

const video = {
  title: "Vídeo de Elena en la óptica",
  note: "El cliente pidió por correo una música más tranquila para el cierre. Falta cambiarla antes de aprobar.",
};

// Count deadlines in days and past events in hours from the start of this example, on days and at hours of work (calendar.mjs).
const START = {
  agency: (client) => ({
    tasks: [
      { id: "t1", title: "Decidir con Cuentas si se para el vídeo de Cendal", client: client(1), due: -2, who: "olga", text: "Cada lead cuesta el doble que hace un mes. La otra opción es cambiarle el principio." },
      { id: "t2", title: "Subir a Meta el banner que ya está aprobado", client: client(0), due: 0, who: "olga", text: "Es «Banner de salida tardía el domingo». Está en Piezas, por publicar." },
      { id: "t3", title: "Entregar el carrusel de desayunos de equipo", client: client(2), due: 1, who: "olga", urgent: true, text: "Son cuatro tarjetas. La última explica cómo pedir pan sin gluten." },
      { id: "t4", title: "Preparar el informe de matrículas del mes", client: client(3), due: 2, who: "olga", text: "La academia quiere comparar las matrículas de dibujo y de pintura antes de la reunión." },
      { id: "t5", title: "Presentar la campaña de primavera", client: client(2), due: 12, who: "olga", text: "La propuesta está en revisión en Piezas. Falta cerrar la hora con el cliente." },
      ...busyTasks(),
    ],
    pieces: [
      { n: 1, name: "Carrusel Escapada Salina 239 €", format: "1080 × 1350", client: client(0), author: "marta", ago: 20, preview: { src: "/pieces/brisa-line.webp", width: 1080, height: 1350 }, note: "Primera versión, con la oferta de enero.", state: "review" },
      { n: 2, name: video.title, format: "1080 × 1920", client: client(1), author: "marta", ago: 27, preview: { src: "/pieces/taller.webp", width: 1080, height: 1920 }, note: video.note, state: "review" },
      { n: 3, name: "Banner de desayunos de equipo", format: "1200 × 628", client: client(2), author: "olga", ago: 30, preview: { src: "/pieces/lumen-renting.webp", width: 1200, height: 628 }, note: "", state: "review" },
      { n: 4, name: "Carrusel Dunas de invierno", format: "1080 × 1350", client: client(0), author: "luis", due: 5, state: "doing" },
      { n: 5, name: "Vídeo de la terraza al amanecer", format: "1080 × 1920", client: client(0), author: "marta", due: -3, state: "doing" },
      { n: 6, name: "Historia de monturas infantiles", format: "1080 × 1920", client: client(1), author: "luis", phase: "ready_for_design", state: "todo" },
      ...morePieces(client),
    ],
    conversations: [
      { id: "rcp_1", channel: "whatsapp", title: "«¿Quedan plazas para la escapada Salina?»", text: "Hola. He visto la escapada Salina de 239 € para dos. ¿Queda alguna habitación para el segundo fin de semana de enero?", from: "Teléfono acabado en 123", client: null, ago: 2 },
      { id: "rcp_2", channel: "email", title: "Cambio en el vídeo de Elena", text: "Nos gustaría cambiar la música del cierre por algo más tranquilo. El resto nos parece perfecto.", from: "carmen.soler@correo.example", client: client(1), ago: 26 },
    ],
    notices: [
      { id: "n1", kind: "mention", who: "marta", piece: "Carrusel Dunas de invierno", client: client(0), text: "¿Lo dejamos en tres tarjetas o añadimos una cuarta con el desayuno?", ago: 1 },
      { id: "n2", kind: "comment", who: "bea", piece: video.title, client: client(1), text: "El cliente pide por correo cambiar la música del cierre. No lo aprobéis hasta que esté.", ago: 4 },
      { id: "n3", kind: "comment", who: "marta", piece: "Banner de desayunos de equipo", client: client(2), text: "Ya está con el logotipo nuevo.", ago: 50, read: true },
    ],
    agents: [{ id: uuid(901), agent: ["Informe semanal", agent("a")], title: "El resumen de la semana está listo", body: "Ya puedes ver el coste por lead de cada cliente.", ago: 6, link: "/next/resultados/" }],
    // The same ones Resultados shows.
    offers: OFFERS.map(({ id, name, client: at, ads }) => ({ id, name, client: client(at), state: "vencida", ads })),
    alerts: ALERTS.map(({ ad, client: at, value }) => ({ ad, client: client(at), value })),
    todos: [],
  }),
  workshop: (client) => ({
    tasks: [], pieces: [], conversations: null, notices: [], offers: [], alerts: [],
    agents: null,
    todos: [
      { id: "d1", title: "Llamar al proveedor de herrajes", client: null, due: -1, who: "lucia", creator: "lucia", text: "Faltan las bisagras de las puertas del aparador." },
      { id: "d2", title: "Entregar la barra", client: client(1), due: 0, who: "lucia", creator: "lucia", text: "Llevar también los dos soportes y el aceite." },
      { id: "d3", title: "Pedir el listón de roble", client: client(0), due: 2, who: "mateo", creator: "lucia", text: "Doce metros, de 40 × 20." },
      { id: "d4", title: "Medir las balconeras", client: client(2), due: null, who: "lucia", creator: "lucia", text: "Son seis. La última hace esquina." },
    ],
  }),
};

const validDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

// Each company shares its work. A request brings the signed-in person, today's visible clients and allowed sources.
// Cast the short names in the fixtures to the very same IDs the session and the directory return.
export function workDemo({ company, clients, fixtures, me: first, now = () => new Date(), ids = {} }) {
  const people = new Map((fixtures?.people ?? PEOPLE[company]).map(([key, name]) => [ids[key] ?? key, name]));
  first ??= people.keys().next().value;
  const person = id => people.has(id) ? { id, display_name: people.get(id) } : null;
  let world, personal;
  function restart() {
    world = (fixtures?.start ?? START[company])(i => clients[i]?.id ?? null);
    personal = new Map();
    for (const [name, kind] of Object.entries(world)) for (const item of kind ?? []) {
      item.revision = 1;
      // A to-do that does not say who wrote it is of whoever has it.
      if (name === "todos") item.creator ??= item.who;
      for (const key of ["who", "author", "creator"]) if (item[key]) item[key] = ids[item[key]] ?? item[key];
      if (item.changes) item.changes = { ...item.changes, by: ids[item.changes.by] ?? item.changes.by };
    }
  }
  restart();
  // The sample work is always as far from today as at the start, as the campaigns of Plan are. What somebody has dated stays.
  const madrid = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
  const start = now().getTime();
  const today = () => madrid.format(now());
  const day = (offset, from) => (typeof offset === "number" ? new Date(Date.parse((from ?? today()) + "T12:00:00Z") + offset * DAY_MS).toISOString().slice(0, 10) : offset ?? null);
  const due = (value) => (typeof value === "number" ? workday(today(), value, { saturdays: fixtures?.saturdays }) : value ?? null);
  const ago = (hours) => new Date(onWorkday(start - hours * 3600_000, start)).toISOString();
  const link = (kind, id) => `/demo/${kind}/${id}/`;
  const work = (own) => ({ schema_version: "oiksys-work.v1", ...own }), error = (status, code, more = {}) => [status, { error: { code, ...more } }];
  const missing = () => error(404, "not_found"), invalid = () => error(422, "invalid_request");
  const forbidden = () => error(403, "forbidden");
  const sources = fixtures?.sources ?? (company === "workshop" ? ["todos"] : ["tasks", "pieces", "signals", "notifications", "reception", "agents", "todos"]);
  const outcomeOf = (source, one) => (source === "pieces"
    ? one.state === "approved" ? { action: "approve", by: one.approvedBy, at: one.approvedAt } : one.state === "doing" && one.changes ? { action: "changes", by: one.changes.by, at: one.changes.at } : null
    : !one.done ? null : source === "reception" ? { action: "classify", by: one.changedBy, at: one.doneAt } : ["tasks", "todos"].includes(source) ? { action: "done", by: one.doneBy, at: one.doneAt } : null);
  function answer(method, url, body, context = {}) {
    const { me = first, visible = clients, allowed = sources, approve = true, results = true } = context;
    const directory = new Map(visible.map(c => [c.id, c]));
    const client = id => directory.has(id) ? { id, name: directory.get(id).name } : null;
    const projectOf = id => directory.get(id)?.plane_project_id ?? directory.get(id)?.plane ?? null;
    // An offer and the adverts that go badly are both rows of the signals.
    const of = source => (["offers", "ads"].includes(source) ? "signals" : source);
    const may = source => allowed.includes(of(source));
    const canReceive = id => !id || !context.recipientClients || context.recipientClients.has(id);
    if (!personal.has(me)) personal.set(me, { later: new Map(), seen: new Map() });
    const { later, seen } = personal.get(me);
    const read = (source, one) => seen.get(source + ":" + one.id) ?? Boolean(one.read);
    const lists = { tasks: world.tasks, todos: world.todos, pieces: world.pieces, notifications: world.notices,
      reception: world.conversations, agents: world.agents, offers: world.offers };
    const visibleToMe = one => !one.client || directory.has(one.client);
    // What Plane keeps is of the projects the person is in: seeing the client in Anuncios is not enough.
    const inPlane = one => !one.client || !context.projects || context.projects.has(projectOf(one.client));
    const mine = (source, one) => visibleToMe(one) && (source !== "tasks" || one.who === me)
      && (!["pieces", "notifications", "offers"].includes(source) || inPlane(one))
      && (source !== "notifications" || one.who !== me)
      && (source !== "todos" || one.client || one.who === me || one.creator === me);
    const rows = source => (lists[source] ?? []).filter(one => mine(source, one));
    const find = (source, id) => source === "ads" ? { id } : rows(source).find(one => (source === "pieces" ? uuid(one.n) : one.id) === id);
    // Whoever wrote it, has it or gave it last may correct it; and anybody who sees it, while it is nobody's.
    // Only whoever wrote it deletes it.
    const manages = one => !one.who || [one.who, one.creator, one.changedBy].includes(me);
    // Only whoever wrote it deletes it, or decides whether it is of a client or private (oiksys-work.v1, what the portal keeps).
    const wrote = one => [undefined, me].includes(one.creator ?? one.who);
    const taskOf = one => ({ id: one.id, title: one.title, note: one.text ?? "", due: due(one.due), client: client(one.client),
      assignee: one.who ? { id: one.who, name: people.get(one.who) } : null, done: Boolean(one.done), revision: one.revision, can: ["done", "assign", ...(manages(one) ? ["edit"] : []), ...(wrote(one) ? ["delete"] : [])] });
    const approval = one => ({ project_id: projectOf(one.client) ?? uuid(1), work_item_id: uuid(100 + one.n),
      execution_id: uuid(one.n), expected_review_version: one.revision - 1, expected_issue_revision: "2026-12-01T00:00:00Z", artifact_sha256: "a".repeat(64) });
    const current = (one, value) => Object.entries(approval(one)).every(([key, expected]) => value?.[key] === expected);
    const path = url.pathname, query = url.searchParams, at = { client, clients: clients.map(c => directory.has(c.id) ? c.id : null), day, due, ago, link, person, projectOf, approval, id: name => ids[name] ?? name };
    if (path.startsWith("/pieces/")) {
      const match = rows("pieces").find(one => one.preview?.src === path && (may("pieces") || (may("signals") && one.state === "approved")));
      return match && method === "GET" ? [200, match.preview] : missing();
    }
    const route = {
      "/api/sections/plan": "tasks", "/api/sections/studio": "pieces", "/api/sections/paid": "signals",
      "/api/sections/notifications": "notifications", "/api/reception/v1/summary": "reception",
      "/api/agentes/v2/notices": "agents", "/api/work/v1/todos": "todos",
    }[path];
    if (route && !sources.includes(route)) return missing();
    if (route && !may(route)) return forbidden();
    if (method === "GET") {
      if (path === "/api/work/v1/people") {
        const recipients = [];
        for (const [id, name] of people) {
          const scope = context.team ? context.team.get(id) : directory;
          if (scope) recipients.push({ id, name, client_ids: [...directory.keys()].filter(client => scope.has(client)) });
        }
        return [200, work({ people: recipients })];
      }
      if (path === "/api/work/v1/later") return [200, work({ items: [...later.values()].filter(item =>
        item.until > today() && may(item.source) && (item.source === "problems" || find(item.source, item.id))) })];
      // What this person has finished in the last two weeks, the latest first.
      if (path === "/api/work/v1/done") {
        const since = new Date(now().getTime() - 14 * 86_400_000).toISOString();
        return [200, work({ items: ["tasks", "todos"].filter(source => sources.includes(source) && may(source)).flatMap(source => rows(source)
          .filter(one => one.done && one.doneBy === me && one.doneAt >= since)
          .map(one => ({ source, id: one.id, title: one.title, client: client(one.client), done_at: one.doneAt, revision: one.revision, can: ["done"] })))
          .sort((a, b) => b.done_at.localeCompare(a.done_at)) })];
      }
      // A link to something already resolved: who decided it, what and when, for whoever may see it.
      if (path === "/api/work/v1/outcome") {
        const source = query.get("source"), one = Object.hasOwn(lists, source) && sources.includes(of(source)) && may(source) ? find(source, query.get("id")) : null;
        const said = one && outcomeOf(source, one);
        return said ? [200, work({ outcome: { source, id: query.get("id"), title: one.title ?? one.piece ?? one.name, client: client(one.client), ...said, by: people.has(said.by) ? { id: said.by, name: people.get(said.by) } : null, at: said.at ?? null } })] : missing();
      }
      if (route === "todos") {
        const id = query.get("client");
        if (id !== null && !directory.has(id)) return missing();
        if (query.get("sent") === "1") return [200, work({ items: rows("todos").filter(one => one.who && one.who !== me && one.giver === me).map(taskOf) })];
        return [200, work({ items: rows("todos").filter(one => id !== null ? one.client === id :
          !one.done && (one.who === me || (!one.who && one.creator === me))).map(taskOf) })];
      }
      if (route === "tasks") return [200, { schema_version: "nexo-plan.v1", timezone: ZONE, day: today(), state: "available", more: false,
        sources: { hoy: { state: "available" } }, items: rows("tasks").filter(one => !one.done).map(one => ({
          id: one.id, revision: one.revision, can: ["done", "assign"], title: one.title, reason: one.text, date: due(one.due),
          client: client(one.client), assignees: [person(one.who)], href: link("browse", one.id), urgent: Boolean(one.urgent), scope: "own", source: { section: "hoy" },
        })) }];
      if (route === "pieces") {
        return [200, studioAnswer({ rows: rows("pieces"), query, me, approve, at })];
      }
      if (route === "notifications") {
        const items = rows(route).map(one => ({ id: one.id, created_at: ago(one.ago), read: read(route, one), can: ["seen"],
          kind: one.kind, value: one.value, text: one.text, actor: person(one.who),
          work_item: { key: one.id.toUpperCase(), name: one.piece, href: link("browse", one.id) },
          client: client(one.client), project: { name: client(one.client)?.name } }));
        const unread = items.filter(item => !item.read);
        return [200, { schema_version: "nexo-notificaciones.v1", workspace_slug: "demo", href: "/demo/notifications/",
          unread: { total: unread.filter(item => item.kind !== "mention").length, mentions: unread.filter(item => item.kind === "mention").length }, items }];
      }
      if (route === "reception") {
        const asked = query.get("client");
        if (asked !== null && !directory.has(asked)) return missing();
        // Of a client, every conversation; of the person, the ones that still wait for somebody.
        const items = rows(route).filter(one => asked !== null ? one.client === asked : !one.done && !read(route, one)).map(one => ({
          id: one.id, channel: one.channel, title: one.title, text: one.text, sender_display: one.from, client: client(one.client),
          client_name: client(one.client)?.name ?? null, unassigned: !one.client, last_message_at: ago(one.ago), answered: Boolean(one.answered), href: null,
          can: [one.client ? "seen" : "classify"],
        }));
        return [200, { schema_version: "oiksys.reception.summary.v1", pending_total: items.length, next_cursor: null, items }];
      }
      if (route === "agents") {
        const notices = rows(route).map(one => ({ id: one.id, agent_id: one.agent[1], agent_name: one.agent[0],
          title: one.title, body: one.body, read: read(route, one), created_at: ago(one.ago), link: results ? one.link : null }));
        return [200, { schema_version: "oiksys.agents.v2", unread: notices.filter(one => !one.read).length, notices }];
      }
      if (route === "signals") return [200, { schema_version: "nexo-paid.v1", ready_to_publish: { items: readyPieces({ rows: rows("pieces"), query, me, at }) }, stats: { items: [] }, next_cursor: {},
        alerts: { items: world.alerts.filter(visibleToMe).map(one => ({ ad: { name: one.ad }, client: client(one.client), verdict: "vigilar", value: one.value })) },
        offer_alerts: { items: rows("offers").map(one => ({ work_item: { id: one.id, name: one.name },
          client: client(one.client), state: one.state, active_ads: one.ads.length, ads: one.ads.map(name => ({ name })) })) } }];
      return null;
    }
    if (method !== "POST") return null;
    const other = fixtures ? [...people.keys()].find(id => id !== me) : company === "agency" ? ids.luis : ids.mateo;
    function conflict(one) {
      const owner = one.who ?? one.author;
      const by = one.changedBy ?? (context.conflict ? other : null);
      return [409, { error: { code: "changed", by: people.get(by) },
        item: { title: one.title ?? one.name ?? one.piece, due: due(one.due), revision: one.revision,
          people: owner ? [{ id: owner, name: people.get(owner) }] : [] } }];
    }
    if (path === "/api/sections/studio/format-approvals") {
      if (!sources.includes("pieces")) return missing();
      if (!may("pieces") || !approve) return forbidden();
      try { approvalRequest(body, "demo"); } catch { return invalid(); }
      if (context.conflict) {
        const one = find("pieces", body.items[0].execution_id);
        return one ? conflict(one) : missing();
      }
      return [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map(item => {
        const { execution_id } = item, one = find("pieces", execution_id);
        const no = (code, status) => ({ execution_id, status: "failed", error: { code, status } });
        if (!one) return no("not_found", 404);
        if (one.author === me) return no("author_cannot_approve", 403);
        if (one.state !== "review" || !current(one, item)) return no("changed", 409);
        Object.assign(one, { state: "approved", approvedAt: now().toISOString(), approvedBy: me });
        return { execution_id, status: "approved", review_version: one.revision++, undo_until: undoUntil(one, me) };
      }) }];
    }
    if (route === "todos") {
      // The same send again, after an answer that was lost: what it had created, and not another one.
      const again = typeof body?.request_id === "string" && world.todos.find(one => one.request === body.request_id && one.creator === me);
      if (again) return [200, work({ item: taskOf(again) })];
      const title = typeof body?.title === "string" && body.title.trim();
      if (!title || title.length > 200 || (body.due != null && !validDay(body.due))
        || (body.note != null && (typeof body.note !== "string" || body.note.length > 2000))
        || (body.assignee_id != null && !people.has(body.assignee_id))) return invalid();
      if (body.client_id != null && !directory.has(body.client_id)) return missing();
      if (!canReceive(body.client_id)) return error(403, "recipient_unavailable");
      const one = { id: randomUUID(), title, text: body.note ?? "", creator: me, client: body.client_id ?? null,
        due: body.due ?? null, who: body.assignee_id ?? null, giver: me, revision: 1, request: body.request_id ?? null };
      if (context.conflict) return conflict(one);
      world.todos.push(one);
      return [201, work({ item: taskOf(one) })];
    }
    const agent = /^\/api\/agentes\/v2\/notices\/([\w-]+)\/read$/.exec(path);
    const match = /^\/api\/work\/v1\/(\w+)\/([\w-]+)\/(done|seen|assign|edit|delete|classify|changes|undo|later)$/.exec(path);
    if (!agent && !match) return null;
    const [, source, id, action] = agent ? ["", "agents", agent[1], "read"] : match;
    const signal = action === "later" && of(source) === "signals";
    // The problems people tell are answered apart (problems-demo.mjs): here they are only put off.
    if (source === "problems" && action === "later" && may(source)) {
      if (body?.until === null) later.delete(source + ":" + id);
      else if (validDay(body?.until) && body.until > today()) later.set(source + ":" + id, { source, id, until: body.until });
      else return invalid();
      return [200, { id }];
    }
    if (!sources.includes(of(source)) || !(signal || Object.hasOwn(lists, source) && source !== "offers")) return missing();
    if (!may(source)) return forbidden();
    // Giving a task away removes it from my list. A second tab submitting my very same revision still gets
    // the conflict, and with the new one I can take it back, while I can see the client and the last change was mine.
    const moved = () => lists[source].find(item => item.id === id && item.changedBy === me
      && [item.revision, item.revision - 1].includes(body?.revision) && visibleToMe(item));
    const one = find(source, id) ?? ((action === "assign" && source === "tasks" || ["assign", "edit"].includes(action) && source === "todos") && moved());
    if (!one) return missing();
    const versioned = ["tasks", "todos"].includes(source) && (["done", "assign"].includes(action) || source === "todos" && ["edit", "delete"].includes(action));
    if (context.conflict && !versioned) return conflict(one);
    const key = source + ":" + id;
    let next;
    if (action === "later") {
      if (body?.until === null) later.delete(key);
      else if (validDay(body?.until) && body.until > today()) later.set(key, { source, id, until: body.until });
      else return invalid();
    } else if (action === "read" && source === "agents") {
      seen.set(key, true);
      return [200, { id, read: true }];
    } else if (action === "seen" && (source === "notifications" || (source === "reception" && one.client))) {
      if (typeof body?.seen !== "boolean") return invalid();
      seen.set(key, body.seen);
    } else {
      if (versioned) {
        if (!Number.isInteger(body?.revision)) return invalid();
        if (body.revision !== one.revision) return conflict(one);
        if (action === "edit") {
          if (!manages(one)) return forbidden();
          // What is not sent stays as it was.
          next = { title: one.title, due: due(one.due), client_id: one.client, assignee_id: one.who ?? null, ...body };
          if (typeof next.title !== "string" || !next.title.trim() || next.title.length > 200 || (next.due !== null && !validDay(next.due))
            || (next.assignee_id !== null && !people.has(next.assignee_id))) return invalid();
          if (next.client_id !== null && !directory.has(next.client_id)) return missing();
          if (body.assignee_id != null && !canReceive(next.client_id)) return error(403, "recipient_unavailable");
          if ((next.client_id ?? null) !== (one.client ?? null) && !(one.client && next.client_id) && !wrote(one)) return forbidden();
        } else if (action === "delete") {
          if (!wrote(one)) return forbidden();
        } else if (action === "done" ? typeof body.done !== "boolean" : body.person_id !== null && !people.has(body.person_id)) return invalid();
        if (action === "assign" && !canReceive(one.client)) return error(403, "recipient_unavailable");
        if (context.conflict) {
          // A competing edit changes the date. The requested action is never applied.
          one.due = day(1, due(one.due));
          one.revision++;
          one.changedBy = other;
          return conflict(one);
        }
        if (action === "done") Object.assign(one, { done: body.done, doneBy: me, doneAt: now().toISOString() });
        else if (action === "edit") Object.assign(one, { creator: one.creator ?? one.who, title: next.title.trim(), due: next.due, client: next.client_id, giver: next.assignee_id === (one.who ?? null) ? one.giver : me, who: next.assignee_id });
        else if (action === "delete") world.todos.splice(world.todos.indexOf(one), 1);
        else Object.assign(one, { creator: one.creator ?? one.who, who: body.person_id, giver: me });
      } else if (source === "reception" && action === "classify") {
        // `null` takes it back, for whoever has just classified it.
        if (body?.client_id === null) {
          if (!one.done || one.changedBy !== me) return conflict(one);
          one.client = null;
          one.done = false;
        } else {
          if (!directory.has(body?.client_id)) return missing();
          if (one.client || one.done) return conflict(one);
          one.client = body.client_id;
          one.done = true;
          one.doneAt = now().toISOString();
        }
      } else if (source === "pieces" && action === "changes") {
        if (!approve || one.author === me) return forbidden();
        if (typeof body?.text !== "string" || !body.text.trim() || body.text.length > 2000) return invalid();
        if (one.state !== "review" || !current(one, body.approval)) return conflict(one);
        one.state = "doing";
        one.changes = { text: body.text, by: me, at: now().toISOString() };
      } else if (source === "pieces" && action === "undo") {
        if (one.state !== "approved" || !undoUntil(one, me)) return error(409, "taken");
        one.state = "review";
      } else return invalid();
      one.revision++;
      one.changedBy = me;
    }
    return [200, work({ id, revision: one.revision })];
  }
  /** The to-dos as they are written above, for a company that keeps them in the portal. */
  const written = () => world.todos.map(one => ({ id: one.id, title: one.title, note: one.text ?? "", due: day(one.due), client: one.client, who: one.who ?? null, creator: one.creator ?? one.who }));
  return { answer, restart, todos: written };
}
