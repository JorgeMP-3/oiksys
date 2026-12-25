// The pieces of the invented agency that Piezas needs to look like a working day, and what Plane would answer about them:
// GET /api/sections/studio with its filters, and the approved ones of GET /api/sections/paid. It is only for the example.
// What Plane does not say today and the page would like to know (the image, whose it is, what was asked to change) is
// marked «new» in docs/contracts/oiksys-work-v1.md and answered here, never in the page.

// `due` is counted in days from today and `ago` in hours before now, as in ../work-demo.mjs.
const image = (name, width, height) => ({ src: `/pieces/${name}.webp`, width, height });
export const morePieces = (client) => [
  { n: 7, name: "Carrusel Nova de ocasión", format: "1080 × 1350", client: client(0), author: "marta", ago: 7, preview: image("nova-ocasion", 1080, 1350), note: "Cambia el precio de la tarjeta 3, como pedisteis.", state: "review" },
  { n: 8, name: "Vídeo de neumáticos de invierno", format: "1080 × 1920", client: client(1), author: "luis", ago: 52, preview: image("neumaticos", 1080, 1920), note: "Dura 12 segundos. La locución es la definitiva.", state: "review" },
  { n: 10, name: "Propuesta de campaña de primavera", client: client(2), author: "marta", ago: 75, what: "proposal", state: "review" },
  { n: 11, name: "Banner de la revisión gratis", client: client(1), author: "marta", due: 1, state: "doing" },
  { n: 12, name: "Carrusel de financiación al 0 %", format: "1080 × 1350", client: client(0), author: "marta", due: 0, preview: image("financiacion", 1080, 1350), state: "doing",
    changes: { by: "luis", text: "El TAE no se lee en el móvil: súbelo de tamaño. Y quita la segunda línea del precio, que ya sale en la tarjeta 2.", ago: 5 } },
  { n: 13, name: "Historia de puertas abiertas", client: client(2), author: "luis", due: 3, state: "doing" },
  { n: 14, name: "Carrusel de mantenimiento de verano", client: client(1), author: null, due: 14, phase: "needs_information", state: "todo" },
  { n: 15, name: "Vídeo de presentación de Brisa Sport", client: client(0), author: "marta", due: 6, phase: "ready_for_design", state: "todo" },
  { n: 16, name: "Banner del plan de ayudas", client: client(2), author: "ana", state: "todo" },
  { n: 17, name: "Banner Nova, entrega en 48 h", format: "1200 × 628", client: client(0), author: "marta", approvedAgo: 22, preview: image("entrega-48", 1200, 628), state: "approved" },
  { n: 18, name: "Vídeo de cita previa en el taller", format: "1080 × 1920", client: client(1), author: "marta", approvedAgo: 47, preview: image("cita-previa", 1080, 1920), state: "approved" },
  { n: 19, name: "Carrusel de renting para autónomos", format: "1080 × 1350", client: client(2), author: "luis", approvedAgo: 74, preview: image("autonomos", 1080, 1350), state: "approved" },
];

// How the pieces that are already running went: null is «no reading», never zero.
const PERFORMANCE = [
  ["Carrusel Nova de otoño", 0, "bien", { spend: "612.40", impressions: 84210, ctr: "2.31", leads: 58, cpl: "10.56" }],
  ["Vídeo de entrega inmediata, versión corta", 0, "vigilar", { spend: "318.00", impressions: 51020, ctr: "1.12", leads: 17, cpl: "18.71" }],
  ["Banner del cambio de aceite", 1, "bien", { spend: "204.90", impressions: 39870, ctr: "1.94", leads: 21, cpl: "9.76" }],
  ["Historia de seminuevos con garantía", 1, "mal", { spend: "210.00", impressions: 44310, ctr: "0.48", leads: 3, cpl: "70.00" }],
  ["Carrusel Lumen, gama completa", 2, "sin_datos", { spend: "41.20", impressions: 6120, ctr: null, leads: null, cpl: null }],
];

// What there is to know of a piece before deciding (what the client asked for and nobody has answered, and what changed after
// the version that waits), how many versions it has had and since when the last one waits: what no server joins today.
const NEWS = { 1: [{ kind: "change", by: "luis", text: "La cuota de la oferta pasa de 239 a 249 € al mes.", ago: 3 }], 2: [{ kind: "message", from: "cliente@ejemplo.invalid", text: "Nos gustaría cambiar la música del cierre por algo más tranquilo. El resto nos parece perfecto.", ago: 26, answered: false }] };
const SENT = { 2: 4 }, VERSION = { 2: 2, 7: 2, 8: 3, 12: 2, 17: 2 }, UNDO_MS = 30 * 60_000;
const extras = (one, at) => ({ version: { n: one.version ?? VERSION[one.n] ?? 1, at: at.ago(SENT[one.n] ?? one.ago ?? 0), by: at.person(one.author) },
  news: (NEWS[one.n] ?? []).map(({ by, ago, ...what }) => ({ ...what, ...(by ? { by: at.person(at.id(by)) } : {}), at: at.ago(ago) })) });
/** Until when an approval can be taken back: half an hour, by who gave it. */
export const undoUntil = (one, me, now = Date.now()) => (one.approvedBy === me && now - Date.parse(one.approvedAt) < UNDO_MS ? new Date(Date.parse(one.approvedAt) + UNDO_MS).toISOString() : null);

const PHASE = { doing: "producing", todo: "briefing" };
const kindOf = (one) => (/^Vídeo/.test(one.name) ? "video" : "design");

/**
 * @param {{ rows: object[], query: URLSearchParams, me: string, approve: boolean, at: object }} o
 *   rows: the pieces this person can see; at: how the world of the example says a person, a client, a day, a link and an approval
 */
function chosen({ rows, query, me, at }) {
  const who = query.get("mine") === "1" ? [me] : (query.get("assignee_ids") ?? "").split(",").filter(Boolean), kind = query.get("kind") ?? "all";
  return rows.filter((one) => (!query.has("project_id") || at.projectOf(one.client) === query.get("project_id"))
    && (!who.length || who.includes(one.author)) && (kind === "all" || kindOf(one) === kind));
}
// Reviews and approvals follow the dates of the read, or the last thirty days without them; what is open does not.
const inside = (query, instant) => { const day = instant.slice(0, 10), from = query.get("from"), to = query.get("to"); return from && to ? day >= from && day <= to : Date.now() - Date.parse(instant) < 30 * 86400_000; };
const pieceOf = (one, at) => ({ work_item: { id: `p${one.n}`, name: one.name, href: at.link("browse", `p${one.n}`) }, project: { id: at.projectOf(one.client), name: at.client(one.client)?.name }, client: at.client(one.client),
  format: one.format, due_date: at.day(one.due), kind: kindOf(one), assignees: one.author ? [at.person(one.author)] : [], preview: one.preview ?? null });

export function studioAnswer({ rows, query, me, approve, at }) {
  // Olga reviews what the others make, and Luis what Olga makes.
  const own = chosen({ rows, query, me, at }), [olga, luis] = ["olga", "luis"].map(at.id);
  return { schema_version: "nexo-estudio.v1", next_cursor: {},
    performance: PERFORMANCE.filter(([, i]) => at.clients[i] && (!query.has("project_id") || at.projectOf(at.clients[i]) === query.get("project_id"))).map(([name, i, verdict, metrics], n) => ({ creative: { name }, client: at.client(at.clients[i]),
      project: { id: at.projectOf(at.clients[i]), name: at.client(at.clients[i])?.name }, verdict, metrics, currency: "EUR", href: at.link("browse", `r${n + 1}`), period: { from: at.day(-30), to: at.day(-1) } })),
    pending: own.filter((one) => PHASE[one.state]).map((one) => ({ ...pieceOf(one, at), phase: one.changes ? "needs_attention" : one.phase ?? PHASE[one.state],
      ...(one.changes ? { changes: { text: one.changes.text, by: at.person(one.changes.by), at: one.changes.at ?? at.ago(one.changes.ago) } } : {}) })),
    to_review: own.filter((one) => one.state === "review" && inside(query, at.ago(one.ago))).map((one) => ({
      ...pieceOf(one, at), ...extras(one, at), what: one.what ?? "format", note: one.note, author: at.person(one.author), reviewers: [at.person(one.author === olga ? luis : olga)], since: at.ago(one.ago),
      ...(one.what ? {} : { can: approve && one.author !== me ? ["approve", "changes"] : [], ...(approve ? { approval: at.approval(one) } : {}), ...(one.author === me ? { blocked: "author" } : {}) }),
    })) };
}

/** `ready_to_publish` of GET /api/sections/paid: approved in the period and with no advert yet. */
export const readyPieces = ({ rows, query, me, at }) => chosen({ rows, query, me, at }).filter((one) => one.state === "approved")
  .map((one) => ({ ...pieceOf(one, at), ...extras(one, at), execution_id: at.approval(one).execution_id, approved_by: at.person(one.approvedBy ?? at.id("olga")), undo_until: undoUntil(one, me), approved_at: one.approvedAt ?? at.ago(one.approvedAgo ?? 0), formats: one.format ? [one.format] : [] })).filter((one) => inside(query, one.approved_at));
