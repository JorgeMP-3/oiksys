// OikSys frame v1 · Clients: the list of the person's clients and the page of one, decided from the answers
// alone. No DOM here, so tests/ can run it. The figures of Anuncios are summed by those of Inicio
// (/inicio-anuncios.js).
import { summarizePaidMedia } from "../../inicio-anuncios.js";
import { digitsOf, numberIn, sameNumber } from "./client-card-model.js";
import { seen } from "./search-words.js";
import { isCompany } from "./known-topics.js";
import { CLIENT_ID, clientPageOf } from "./client-id.js";
export { CLIENT_ID, clientPageOf };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FILTER_FROM = 12;

/**
 * What the address asks for: the list, one client (only its ID, and only when it is well formed and alone), or a
 * client this page will not look for (repeated, empty or malformed: the same answer as one that is not yours).
 * @param {string} search  location.search
 * @returns {{ kind: "list" } | { kind: "client", id: string } | { kind: "unknown" }}
 */
export function chosenOf(search) {
  const asked = new URLSearchParams(search).getAll("cliente");
  if (!asked.length) return { kind: "list" };
  return asked.length === 1 && CLIENT_ID.test(asked[0]) ? { kind: "client", id: asked[0] } : { kind: "unknown" };
}

/**
 * The answer of GET /api/bff/v1/my-clients (oiksys.bff-my-clients.v1), as the page uses it: the well-formed clients,
 * by name. An answer that is not the contract's is a failed read (502), never an empty list.
 * @returns {{ id: string, name: string, plane: string | null }[]}
 */
export function myClientsOf(body) {
  if (body?.schema_version !== "oiksys.bff-my-clients.v1" || !Array.isArray(body.clients)) throw Object.assign(new Error("my_clients_invalid"), { status: 502 });
  return body.clients.filter((client) => typeof client?.id === "string" && CLIENT_ID.test(client.id) && typeof client.name === "string" && client.name.trim())
    .map((client) => ({ id: client.id, name: client.name.trim(), ...(client.line ? { line: client.line } : {}), ...(client.directory_only === true ? { directoryOnly: true } : {}), ...(client.logo?.src ? { logo: client.logo } : {}), ...(client.colour?.value ? { colour: client.colour } : {}),
      plane: typeof client.plane_project_id === "string" && UUID.test(client.plane_project_id) ? client.plane_project_id : null }))
    .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }) || (a.id < b.id ? -1 : 1));
}

/**
 * What the list says when the BFF could not apply Plane membership (`plane_membership_known: false`): the list is
 * exact for directory, Anuncios and CRM grants, but a client the person only sees through Plane may be missing. Not an error: one
 * line. `link` when the session has no Plane link (the frame's own line), `down` when Plane did not answer. Without
 * the field (an older BFF) or with true, nothing.
 */
export function membershipNotice(body, session) {
  if (session?.installed?.plane === false || body?.plane_membership_known !== false) return null;
  return session?.plane_connected === false ? "link" : "down";
}

/** Why the list did not arrive: this account is not of the team (403), or it failed. */
export const listFailure = (error) => (error?.status === 403 ? "denied" : "down");

/** The client the address names, only when it is one of the person's: null otherwise («No encontramos ese cliente»). */
export const clientOf = (clients, chosen) => (chosen.kind === "client" ? clients.find((client) => client.id === chosen.id) ?? null : null);

/**
 * The clients of Anuncios (GET /clients) that are on the person's list, each with the ID of the list. Anuncios names a
 * client by its Plane project (`id`) and gives its OikSys ID apart (`oiksys_id`, or null); the match is by
 * `oiksys_id`, and by `id` when that is itself an OikSys ID. Only those with a wall, as Inicio reads them.
 * @returns {{ key: string, client: object }[]}  `client` is Anuncios' own, to ask its totals with
 */
export function adsOf(clients, adsClients) {
  const mine = new Set(clients.map((client) => client.id)), seen = new Set(), out = [];
  for (const client of Array.isArray(adsClients) ? adsClients : []) {
    if (!client?.wall_enabled || typeof client.id !== "string") continue;
    const key = [client.oiksys_id, client.id].find((id) => typeof id === "string" && CLIENT_ID.test(id));
    if (!key || !mine.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, client });
  }
  return out;
}

/**
 * The Ads figures of one client from its totals (oiksys-ads.totals.v1), with the sums of Inicio: the group with most
 * spend; the others are counted, never added. null when Anuncios has nothing for it in the period.
 */
export function figuresOf(totals) {
  const summary = summarizePaidMedia([{ id: "client", name: "" }], new Map([["client", totals]]));
  if (!summary) return null;
  const { spend, leads, cpl, currency, change, synthetic, otherGroups } = summary;
  return { spend, leads, cpl, currency, change, synthetic, otherGroups };
}

/**
 * The figures of the list: for each client on it, `ready` (its figures), `none` (not read in Anuncios, or nothing
 * in the period) or `failed` (Anuncios did not answer for it).
 * @param {{ key: string }[]} matched  adsOf
 * @param {PromiseSettledResult<object>[]} settled  one answer per matched client, in the same order
 * @returns {Map<string, { kind: "ready", figures: object } | { kind: "failed" }>}  a client that is not here is `none`
 */
export function listFigures(matched, settled) {
  const out = new Map();
  settled.forEach((answer, i) => {
    // A client Anuncios denies or does not know for this person is one it does not read: `none`, like the rest.
    if (answer.status !== "fulfilled") { if (![403, 404].includes(answer.reason?.status)) out.set(matched[i].key, { kind: "failed" }); return; }
    const figures = figuresOf(answer.value);
    if (figures) out.set(matched[i].key, { kind: "ready", figures });
  });
  return out;
}

/**
 * What the list adds up to, with the sums of Inicio: one total for each currency, never of two together, with how many clients
 * are in it; the one with most clients first. `failed` is how many did not answer. When the figures of one currency are counted
 * in different ways nothing is added, and `apart` says so. Null with only one client: its row already says it.
 * @returns {{ rows: object[], failed: number, apart: boolean } | null}
 */
export function totalsOf(matched, settled) {
  const read = settled.flatMap((answer, i) => (answer.status === "fulfilled" && answer.value?.groups?.length ? [[matched[i].client, answer.value.groups]] : []));
  if (read.length < 2) return null;
  const kindOf = (group) => [group.currency, group.definition_id, group.data_origin].join("|"), kinds = new Map(read.flatMap(([, groups]) => groups.map((group) => [kindOf(group), group.currency])));
  const failed = settled.filter((answer) => answer.status === "rejected" && ![403, 404].includes(answer.reason?.status)).length;
  if (new Set(kinds.values()).size < kinds.size) return { rows: [], failed, apart: true };
  const rows = [...kinds.keys()].map((kind) => {
    const { spend, leads, cpl, currency, change, clients } = summarizePaidMedia(read.map(([client]) => client), new Map(read.map(([client, groups]) => [client.id, { groups: groups.filter((group) => kindOf(group) === kind) }])));
    return { spend, leads, cpl, currency, change, clients };
  });
  return { rows: rows.sort((a, b) => b.clients - a.clients || b.spend - a.spend), failed, apart: false };
}

/**
 * Whether Anuncios denied every client read one by one (each answer a 403): then the person has no access to Anuncios
 * for this list, as when the batch read leaves every client out (`ads_denied` of batchAnswers), and not «no ads».
 * One 404 or one other answer is enough to say nothing: those clients are read, or simply not there.
 */
export const everyDenied = (settled) => settled.length > 0 && settled.every((answer) => answer.status === "rejected" && answer.reason?.status === 403);

/** The clients whose name has every word of `text` at the start of one of its words, without accents or case. */
const fold = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function matching(clients, text) {
  const asked = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  return clients.filter((client) => { const words = fold(client.name).split(/[^a-z0-9]+/); return asked.every((word) => words.some((own) => own.startsWith(word))); });
}

/**
 * What a block does with a failed read of its owner: `omit` it (the owner denies the person, 403, or does not know
 * the client for them, 404), `link` (no Plane link: one whole state on the page), `big` (too much to read at once) or
 * `down` (say so, with «Reintentar»).
 */
export function blockFailure(error) {
  if (error?.status === 403 || error?.status === 404) return "omit";
  if (error?.status === 409 && error.code === "plane_link_required") return "link";
  if (error?.status === 409 && error.code === "read_limit") return "big";
  return "down";
}

/**
 * Block «Anuncios»: `empty` when Anuncios has nothing for the client in the period, else every group it gives (one per
 * currency and way of counting), in its order, each with its own figures and its own days without data. They are never
 * added, and what is missing in one is never said of another. `synthetic`: Anuncios says that all of them are invented.
 */
export function adsBlockOf(totals) {
  if (!Array.isArray(totals?.groups) || totals.groups.some((group) => decimal(group?.current?.spend) === null || total(group?.current?.leads) === null)) return { kind: "down" };
  const groups = totals.groups.map((group) => ({ figures: figuresOf({ groups: [group] }), missing: coverageOf(group) }));
  return groups.length ? { kind: "ready", groups, synthetic: groups.every(({ figures }) => figures.synthetic) } : { kind: "empty" };
}

const total = (value) => (Number.isFinite(value) && value >= 0 ? value : null);

/**
 * The days of the period in which a group of Anuncios has data, when some have none: its figures are then of fewer days
 * than the period says.
 * @returns {{ days: number, of: number } | null}  null: every day has data, or Anuncios does not say
 */
export function coverageOf(group) {
  const days = total(group?.coverage?.days_with_rows), of = total(group?.coverage?.requested_days);
  return days !== null && of !== null && days < of ? { days, of } : null;
}

// What Jev says of an advert, the ones that ask for a look first, and how many adverts the block names.
export const VERDICTS = ["bad", "warn", "insufficient", "good", "unknown"], ADS_SHOWN = 5;
const LOOK = ["bad", "warn"];
/**
 * Block «Lo que pide una mirada» (oiksys-ads.ads.v1, GET /clients/<id>/ads?order=attention): how many adverts of the
 * client Jev has in each verdict, and the ones that are expensive or to be watched, each with its own figures.
 * `extra`: how many more there are than the ones named. A count Anuncios did not give is not shown, never a zero.
 */
export function attentionOf(body) {
  const counts = body?.kpis?.by_verdict;
  if (body?.schema !== "oiksys-ads.ads.v1" || !Array.isArray(body.results) || !counts || typeof counts !== "object") return { kind: "down" };
  const verdicts = VERDICTS.map((id) => ({ id, count: total(counts[id]) })).filter(({ count }) => count > 0);
  const ads = body.results.filter((ad) => LOOK.includes(ad?.verdict?.class)).slice(0, ADS_SHOWN).map((ad) => ({
    name: typeof ad.name === "string" && ad.name.trim() ? ad.name.trim() : null, verdict: ad.verdict.class, doubt: ad.verdict.uncertain === true,
    figures: (Array.isArray(ad.metrics) ? ad.metrics : []).map((group) => ({ currency: group?.currency, spend: decimal(group?.current?.spend), cpl: decimal(group?.current?.cpl) })) }));
  const asked = verdicts.filter(({ id }) => LOOK.includes(id)).reduce((sum, { count }) => sum + count, 0);
  return { kind: verdicts.length || ads.length ? "ready" : "empty", verdicts, ads, extra: Math.max(0, asked - ads.length) };
}

/** The one period every account of the answer was read for (`periods` of oiksys-ads.v1), or null when they differ. */
export function commonPeriodOf(body) {
  const periods = Array.isArray(body?.periods) ? body.periods : [], first = periods[0];
  return first && periodOf(first.from, first.to) && periods.every((period) => period?.from === first.from && period?.to === first.to) ? { from: first.from, to: first.to } : null;
}

/**
 * Block «Resultados del CRM» (oiksys-ads.crm.v1): each source apart (Anuncios does not add them and neither does
 * this page); `why` when there is nothing to show and the answer says why; `empty` when the CRM has no data.
 * A total the CRM did not give is null («sin dato»), never zero.
 */
export function crmBlockOf(body) {
  if (body?.schema !== "oiksys-ads.crm.v1") return { kind: "down" };
  if (["unlinked", "no_window", "not_in_crm"].includes(body.status)) return { kind: "why", status: body.status };
  if (body.status !== "ok" || !Array.isArray(body.sources)) return { kind: "down" };
  if (!body.sources.length) return { kind: "empty" };
  return { kind: "ready", from: body.from ?? null, to: body.to ?? null, synthetic: body.data_origin === "synthetic", sources: body.sources.map((source) => ({
    name: [source?.provider, source?.source_name].filter((part) => typeof part === "string" && part.trim()).join(" · ") || null,
    leads: total(source?.counts?.leads_total), appointments: total(source?.counts?.appointments_total), sales: total(source?.counts?.sales_total),
    complete: source?.complete !== false })) };
}

/**
 * Whether the list has its figure columns: not when Anuncios denies the person, nor when it answered and no client
 * of the list has figures (each would be an empty row). While loading, and with Anuncios down, they stay.
 * @param {{ kind: string, figures?: Map<string, object> }} ads
 */
export const figureColumns = (ads) => ads?.kind !== "absent" && ads?.kind !== "denied" && !(ads?.kind === "ready" && !ads.figures?.size);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/**
 * The dates of a period the answer brings (`from`, `to`: ISO dates, both inclusive), as the team reads them:
 * «13 oct – 11 nov 2026». null when either is missing or not a date: nothing is made up.
 */
export function periodOf(from, to) {
  if (!DAY.test(from ?? "") || !DAY.test(to ?? "") || from > to) return null;
  const date = (iso) => new Date(`${iso}T12:00:00Z`);
  const [a, b] = [date(from), date(to)];
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  const day = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
  const year = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `${(from.slice(0, 4) === to.slice(0, 4) ? day : year).format(a)} – ${year.format(b)}`.replaceAll(".", "");
}


/** The text the list is filtered by, as the address carries it (`?buscar=`): one value, trimmed and short, or "". */
export function listFilterOf(search) {
  const asked = new URLSearchParams(search).getAll("buscar");
  return asked.length === 1 ? listFilter(asked[0]) : "";
}
/** The longest text the list is filtered by: the field takes no more, and neither does the address. */
export const FILTER_MAX = 80;
/** The one form of the filter's text: what is typed, what the list is matched against and what the address carries. */
export const listFilter = (text) => String(text ?? "").trim().slice(0, FILTER_MAX);

/**
 * The address of this page with one thing changed: the period of a client (`periodo`) or the filter of the list
 * (`buscar`). What says nothing leaves the address; the rest of it stays as it was.
 * @param {string} search  location.search
 * @param {{ periodo?: string, buscar?: string }} changes
 * @returns {string} the query string, with its «?», or "" when nothing is left
 */
export function clientsAddress(search, changes) {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes)) {
    const kept = name === "periodo" ? (CLIENT_PERIODS.includes(value) && value !== "last_30_days" ? value : "") : name === "buscar" ? listFilter(value) : null;
    if (kept === null) continue;
    if (kept) params.set(name, kept); else params.delete(name);
  }
  const text = params.toString();
  return text ? "?" + text : "";
}

export const CLIENT_PERIODS = ["last_7_days", "last_30_days", "month", "last_month", "last_90_days"];
/** The URL selects only presets both owner reads accept, using custom dates for the closed windows. */
export function clientPeriodOf(search, now = new Date()) {
  const asked = new URLSearchParams(search).getAll("periodo");
  const key = asked.length === 1 && CLIENT_PERIODS.includes(asked[0]) ? asked[0] : "last_30_days";
  if (key === "last_30_days" || key === "month") return { key, query: `period=${key}` };
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const from = new Date(today), to = new Date(today);
  if (key === "last_month") { from.setUTCDate(1); from.setUTCMonth(from.getUTCMonth() - 1); to.setUTCDate(0); }
  else { from.setUTCDate(from.getUTCDate() - (key === "last_7_days" ? 7 : 90)); to.setUTCDate(to.getUTCDate() - 1); }
  const iso = (date) => date.toISOString().slice(0, 10);
  return { key, query: `period=custom&from=${iso(from)}&to=${iso(to)}` };
}

/** Only a common, real window of every displayed Ads group can be named or compared to the CRM. */
export function adsDatesOf(totals) {
  const groups = totals?.groups;
  if (!Array.isArray(groups) || !groups.length) return null;
  const first = groups[0]?.period;
  return first && periodOf(first.from, first.to) && groups.every((g) => g.period?.from === first.from && g.period?.to === first.to)
    ? { from: first.from, to: first.to } : null;
}

const decimal = (value) => (typeof value === "number" || typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)) && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
/** Reuse owner-certified costs, only beside the same spend, currency and dates actually displayed in Ads. */
export function crmCostsOf(body, totals) {
  const dates = adsDatesOf(totals), figures = figuresOf(totals), groups = totals?.groups;
  if (!dates || !figures || figures.synthetic || figures.otherGroups || dates.from !== body?.from || dates.to !== body?.to ||
      !body?.spend?.currency || body.spend.reason != null || body.spend.currency !== figures.currency ||
      decimal(body.spend.amount) !== figures.spend || groups.some((g) => decimal(g.current?.spend) === null) || !Array.isArray(body.sources)) return null;
  const rows = body.sources.map((source) => ["lead", "appointment", "sale"].map((metric, i) => {
    const cost = source?.cost?.[metric], field = ["leads_total", "appointments_total", "sales_total"][i];
    return source?.complete === true && total(source.counts?.[field]) > 0 && cost?.reason == null ? decimal(cost?.value) : null;
  }));
  return rows.some((row) => row.some((value) => value !== null)) ? { currency: figures.currency, rows } : null;
}

/** Whether a block says something also of a client that this person only has in the list: what is written of it, and the applications. */
export const ofAnyClient = (id) => ["context", "reads", "card", "colleagues"].includes(id) || id.startsWith("app:");

/** Keep the first picture. Fit others at the same height while their combined width stays under 1.95 times that height. */
export function besideFirst(pictures) {
  let width = 0;
  return pictures.filter(({ width: w, height: h }, index) => {
    const ratio = w / h;
    if (index && !(width + ratio < 1.95)) return false;
    width += ratio;
    return true;
  });
}

// What looks like a telephone is one number, as in the portal search. Words must match the same contact.
export function directoryOf(clients, query, rowsOf, contacts, recent = new Map()) {
  const text = seen(query.trim()), words = text.split(/\s+/).filter(Boolean), number = numberIn(text);
  const matches = (line) => words.every((word) => line.includes(word));
  const groups = { waiting: [], active: [], others: [] }, results = [];
  for (const client of clients) {
    if (isCompany(client.name)) continue;
    const people = contacts.get(client.id) ?? [], name = text ? seen(client.name) : "", description = text ? name + " " + seen(client.line ?? "") : "";
    const named = !text || matches(description);
    const contact = text && people.find((one) => (number && one.phone && sameNumber(number, digitsOf(one.phone))) ||
      matches([description, one.name, one.role, one.email, ...(number ? [] : [one.phone, one.phone?.replace(/\D/g, "")])].map((s) => seen(s ?? "")).join(" ")));
    if (text && !contact && !named) continue;
    const rows = rowsOf(client.id), latest = recent.get(client.id) ?? [];
    const waits = rows.filter((one) => one.pending);
    const group = waits.length ? "waiting" : rows.length || latest.length ? "active" : "others";
    const entry = { client, rows, latest, waits, group, people, contact: named ? null : contact, rank: !text || name.startsWith(words[0]) ? 0 : named ? 1 : 2 };
    groups[group].push(entry);
    results.push(entry);
  }
  const hour = (one) => one.rows.find((w) => w.row.shows?.hour && w.due === w.today)?.row.shows.hour ?? "99";
  if (text) results.sort((a, b) => a.rank - b.rank || b.waits.length - a.waits.length);
  else {
    groups.waiting.sort((a, b) => hour(a).localeCompare(hour(b)) || b.waits.length - a.waits.length);
    // The directory arrives in name order. Keep it for ties and for everyone without a date.
    const next = ({ rows }) => rows[0]?.due ? rows[0].due + (rows[0].row.shows?.hour || "") : "9";
    groups.active.sort((a, b) => next(a).localeCompare(next(b)));
  }
  // Only the full directory, without the office, can give its waiting cards more room on a wide screen.
  const count = groups.waiting.length, waitingColumns = text || results.length > 6 || !count ? null : [1, 2, 4].includes(count) ? 2 : 3;
  return { ...groups, results, waitingColumns };
}

const comparable = (name) => seen(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Closest first, including archived or hidden clients that an administrator sees in the registry. */
export function similarClients(name, rows) {
  const parts = comparable(name), whole = parts.join("");
  if (!whole) return [];
  return rows.map((one) => {
    const words = comparable(one.name), exact = whole === words.join("");
    const score = exact ? Infinity : parts.filter((part) => part.length >= 4 && words.some((word) => word.startsWith(part))).length;
    return { one, score };
  }).filter(({ score }) => score).sort((a, b) => b.score - a.score).slice(0, 3).map(({ one }) => one);
}
