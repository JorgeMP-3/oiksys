// OikSys frame v1 · what Clientes asks each application for, and the shape in which it is drawn. Every read is one that
// exists today, and each owner checks its own permission. What the answers mean is in clients-model.js. No DOM here.
import { batchAnswers, batchMissing } from "./inicio-model.js";
import { ADS_SHOWN, adsBlockOf, adsDatesOf, adsOf, attentionOf, clientWebsOf, commonPeriodOf, crmBlockOf, crmCostsOf, currentMonth, everyDenied, listFigures, merge, monthName, myClientsOf, membershipNotice, periodOf, planBlockOf, publishedWebOf, studioBlockOf } from "./clients-model.js";
import { receptionRows, todoRows } from "./home-model.js";
import T from "./es-work.js";

const ADS = "/api/anuncios/v1", ADS_PERIOD = "last_30_days", PLAN_PAGES = 20, SLOW = 65_000;
const failed = (status, code) => Object.assign(new Error(code), { status, code });

/**
 * @param {(url: string, o?: object) => Promise<any>} read  rejects with `status` and `code`
 * @param {(href: unknown) => string | null} link  a link inside this person's Plane, or none
 * @param {object[]} [blocks]  blocks available to this person, including the installation's modules
 * @param {ReturnType<typeof import("./home-reads.js").homeReads>} [work]
 */
export function clientReads({ read, link, blocks = [], work = { sources: {} }, session = null }) {
  const id = (client) => encodeURIComponent(client.id);
  // Who Anuncios has. It is asked for beside the clients, so that nobody waits for it, and once for each reading of them.
  let inAds = null;
  const readInAds = () => { const own = inAds = read(`${ADS}/clients`); own.catch(() => { if (inAds === own) inAds = null; }); return own; };
  /** Nothing is asked of Anuncios about a client that it does not have. If who it has cannot be read, it is asked as well. */
  async function known(client) {
    const all = (await (inAds ?? readInAds()).catch(() => null))?.clients;
    if (Array.isArray(all) && !all.some((one) => [one?.oiksys_id, one?.id].includes(client.id))) throw failed(404, "not_in_ads");
  }
  // The figures of every client in one read; an Anuncios without it (404 or 405) gets one read per client.
  async function figures(clients) {
    const matched = adsOf(clients, (await (inAds ?? readInAds()))?.clients), open = matched.map((entry) => entry.client);
    if (!matched.length) return new Map();
    try {
      const answer = batchAnswers(open, await read(`${ADS}/clients/totals?period=${ADS_PERIOD}`));
      return listFigures(matched.filter((entry) => answer.open.includes(entry.client)), answer.settled);
    } catch (error) { if (!batchMissing(error)) throw error; }
    const settled = await Promise.allSettled(open.map((client) => read(`${ADS}/clients/${encodeURIComponent(client.id)}/totals?period=${ADS_PERIOD}`)));
    if (everyDenied(settled)) throw failed(403, "ads_denied");
    return listFigures(matched, settled);
  }
  async function plan(client) {
    const month = currentMonth(), pages = [];
    let cursors = {};
    do {
      const page = await read("/api/sections/planner?" + new URLSearchParams({ month, project_id: client.plane, ...Object.fromEntries(Object.entries(cursors).filter(([, cursor]) => cursor).map(([key, cursor]) => ["cursor_" + key, cursor])) }), { timeout: SLOW });
      if (page?.schema_version !== "nexo-planificador.v1" || !Array.isArray(page.current)) throw failed(502, "plan_invalid");
      pages.push(page);
      cursors = page.next_cursor ?? {};
    } while (Object.values(cursors).some(Boolean) && pages.length < PLAN_PAGES);
    // Past the pages this block reads the count would be short, and a short count is a wrong one.
    if (Object.values(cursors).some(Boolean)) throw failed(409, "read_limit");
    const shown = planBlockOf(merge(pages));
    return { ...shown, month: monthName(shown.month ?? month) };
  }
  async function webs(client) {
    const own = clientWebsOf(await read("/api/webs"), client);
    const published = await Promise.all(own.map((web) => read(`/api/webs/${encodeURIComponent(web.slug)}/versions`).then((body) => (publishedWebOf(body) ? web : null), (error) => { if ([403, 404].includes(error.status)) return null; throw error; })));
    const found = published.filter(Boolean).map(({ slug, name }) => ({ slug, name }));
    return { kind: found.length ? "ready" : "empty", webs: found };
  }
  /** Each block: its read for one client and one period. `plane`: only for a client whose project the person is in. */
  const BLOCKS = {
    todos: { read: async (client) => { const rows = todoRows(await read(`/api/work/v1/todos?client=${id(client)}`)); return { kind: rows.length ? "ready" : "empty", rows }; } },
    ads: { periodic: true, read: async (client, period) => {
      await known(client);
      const totals = await read(`${ADS}/clients/${id(client)}/totals?${period.query}`), dates = adsDatesOf(totals);
      return { ...adsBlockOf(totals), totals, dates: dates && periodOf(dates.from, dates.to) };
    } },
    // Which adverts of the client ask for a look, as Jev reads them.
    attention: { periodic: true, read: async (client, period) => {
      await known(client);
      const body = await read(`${ADS}/clients/${id(client)}/ads?${period.query}&order=attention&limit=${ADS_SHOWN}`), dates = commonPeriodOf(body);
      return { ...attentionOf(body), dates: dates && periodOf(dates.from, dates.to) };
    } },
    crm: { periodic: true, read: async (client, period) => { const body = await read(`${ADS}/clients/${id(client)}/crm?${period.query}`); return { ...crmBlockOf(body), body, dates: periodOf(body?.from, body?.to) }; } },
    // What people outside the company have said about this client, also what has already been seen.
    reception: { read: async (client) => { const rows = receptionRows(await read(`/api/reception/v1/summary?client=${id(client)}`)); return { kind: rows.length ? "ready" : "empty", rows }; } },
    studio: { plane: true, read: async (client) => studioBlockOf(await read("/api/sections/studio?" + new URLSearchParams({ project_id: client.plane }), { timeout: SLOW }), link, T.clients.untitled) },
    plan: { plane: true, read: plan },
    webs: { plane: true, read: webs },
  };
  for (const { id: key, endpoint } of blocks) {
    if (!key.startsWith("app:") || !endpoint) continue;
    BLOCKS[key] = { read: async client => {
      const body = await read(endpoint + "?client=" + id(client));
      if (body?.schema_version !== "oiksys-work.v1" || body.client_id !== client.id || !Array.isArray(body.items)
        || body.items.some(item => typeof item?.label !== "string" || typeof item.text !== "string"))
        throw failed(502, "application_invalid");
      return body.items.length ? { kind: "ready", items: body.items } : { kind: "omit" };
    } };
  }
  return {
    clients: async () => { inAds = null; if (blocks.some(({ id }) => id === "ads")) readInAds(); const body = await read("/api/bff/v1/my-clients"); return { clients: myClientsOf(body), missing: membershipNotice(body, session) }; },
    figures,
    people: async () => ((await read("/api/work/v1/people")).people ?? []).map((one) => ({ ...one, client_ids: Array.isArray(one.client_ids) ? one.client_ids : [] })),
    // What waits for this person, read as Inicio reads it (home-reads.js).
    work: work.sources, later: work.later,
    registry: async () => (await read("/api/admin/client-registry"))?.clients ?? [],
    block: (name) => BLOCKS[name] ?? null,
    /** What each result of the CRM cost, only beside the same money and days that Anuncios shows. */
    costs: (crm, ads) => (crm?.body && ads?.totals ? crmCostsOf(crm.body, ads.totals) : null),
  };
}
