// OikSys frame v1 · what Clientes asks each application for, and the shape in which it is drawn. Every read is one that
// exists today, and each owner checks its own permission. What the answers mean is in clients-model.js. No DOM here.
import { batchAnswers, batchMissing } from "./inicio-model.js";
import { ADS_SHOWN, adsBlockOf, adsDatesOf, adsOf, attentionOf, clientWebsOf, commonPeriodOf, crmBlockOf, crmCostsOf, currentMonth, everyDenied, listFigures, merge, monthName, myClientsOf, membershipNotice, periodOf, planBlockOf, publishedWebOf, studioBlockOf, totalsOf } from "./clients-model.js";
import { namePeople, worksOf } from "./application-work.js";
import { AGENT_READS, readsOf } from "./agent-reads.js";
import { readContext } from "./clients-context.js";
import T from "./es-work.js";

const ADS = "/api/anuncios/v1", ADS_PERIOD = "last_30_days", PLAN_PAGES = 20, SLOW = 65_000;
const failed = (status, code) => Object.assign(new Error(code), { status, code });

/**
 * @param {(url: string, o?: object) => Promise<any>} read  rejects with `status` and `code`
 * @param {(href: unknown) => string | null} link  a link inside this person's Plane, or none
 * @param {object[]} [blocks]  the blocks of a client this person has, also the ones of the applications of the installation
 * @param {ReturnType<typeof import("./home-reads.js").homeReads>} [work]
 * @param {boolean} [manages]  whether this person administers: who may not read what is known is told where that is given
 */
export function clientReads({ read, link, blocks = [], work = { sources: {} }, session = null, manages = false }) {
  const id = (client) => encodeURIComponent(client.id), waiting = { ...work.sources };
  // Who Anuncios has, once the list has asked for it. An open client asks only for what is its own, and not for this.
  let inAds = null;
  // The piece that each row of Inicio opens, by the name of the row: only those can be opened there. With the list read, it is known.
  let inHome = null;
  // The page of a client asks for them twice at the same time, for what waits for this person and for the block of its pieces: it is one read.
  let coming = null;
  if (waiting.pieces) waiting.pieces = () => coming ??= work.sources.pieces().then((rows) => { inHome = new Map(rows.map((row) => [row.key, row.piece])); return rows; }).finally(() => { coming = null; });
  async function studio(client) {
    const [value] = await Promise.all([read("/api/sections/studio?" + new URLSearchParams({ project_id: client.plane }), { timeout: SLOW }), inHome ?? waiting.pieces?.().catch(() => null)]);
    return studioBlockOf(value, link, T.clients.untitled, inHome);
  }
  /** Nothing is asked of Anuncios about a client that the list has said it does not have. */
  const known = (client) => { if (inAds && !inAds.some((one) => [one?.oiksys_id, one?.id].includes(client.id))) throw failed(404, "not_in_ads"); };
  // The figures of every client in one read, and what they add up to; an Anuncios without it (404 or 405) gets one read per client.
  const listed = (matched, settled) => ({ of: listFigures(matched, settled), totals: totalsOf(matched, settled) });
  async function figures(clients) {
    const all = (await read(`${ADS}/clients`))?.clients, matched = adsOf(clients, all), open = matched.map((entry) => entry.client);
    inAds = Array.isArray(all) ? all : null;
    if (!matched.length) return { of: new Map(), totals: null };
    try {
      const answer = batchAnswers(open, await read(`${ADS}/clients/totals?period=${ADS_PERIOD}`));
      return listed(matched.filter((entry) => answer.open.includes(entry.client)), answer.settled);
    } catch (error) { if (!batchMissing(error)) throw error; }
    const settled = await Promise.allSettled(open.map((client) => read(`${ADS}/clients/${encodeURIComponent(client.id)}/totals?period=${ADS_PERIOD}`)));
    if (everyDenied(settled)) throw failed(403, "ads_denied");
    return listed(matched, settled);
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
    // What the company knows of the client, without a period. Whoever may not read it has no block, unless they administer.
    context: { read: (client) => readContext(read, client.id).catch((error) => { if (manages && error.status === 403) return { kind: "denied" }; throw error; }) },
    // What the agents of this person read of the client. It is a line of the block before, and never a block: what fails is said there.
    reads: { read: async (client) => ({ kind: "omit", of: readsOf(await read(`${AGENT_READS}?client=${id(client)}`).then((body) => ({ status: 200, body }), (error) => ({ status: error?.status ?? 0 }))) }) },
    ads: { periodic: true, read: async (client, period) => {
      known(client);
      const totals = await read(`${ADS}/clients/${id(client)}/totals?${period.query}`), dates = adsDatesOf(totals);
      return { ...adsBlockOf(totals), totals, dates: dates && periodOf(dates.from, dates.to) };
    } },
    // Which adverts of the client ask for a look, as Jev reads them.
    attention: { periodic: true, read: async (client, period) => {
      known(client);
      const body = await read(`${ADS}/clients/${id(client)}/ads?${period.query}&order=attention&limit=${ADS_SHOWN}`), dates = commonPeriodOf(body);
      return { ...attentionOf(body), dates: dates && periodOf(dates.from, dates.to) };
    } },
    crm: { periodic: true, read: async (client, period) => { const body = await read(`${ADS}/clients/${id(client)}/crm?${period.query}`); return { ...crmBlockOf(body), body, dates: periodOf(body?.from, body?.to) }; } },
    studio: { plane: true, read: studio },
    plan: { plane: true, read: plan },
    webs: { plane: true, read: webs },
  };
  for (const { id: key, endpoint, href } of blocks) {
    if (!key.startsWith("app:") || !endpoint) continue;
    BLOCKS[key] = { read: async (client) => {
      const body = await read(`${endpoint}?client=${id(client)}`);
      if (body?.schema_version !== "oiksys-work.v1" || body.client_id !== client.id || !Array.isArray(body.items) || body.items.some((item) => typeof item?.label !== "string" || typeof item.text !== "string")) throw failed(502, "application_invalid");
      if (!body.items.length) return { kind: "omit" };
      // `items`, in words, is what every application sends. `work`, the same with its picture, only the ones that have learnt it.
      const seen = worksOf(body, { endpoint, href });
      await namePeople(read, seen.work);
      return { kind: "ready", items: body.items, ...(seen.work.length ? seen : {}) };
    } };
  }
  return {
    clients: async () => { inAds = inHome = null; const body = await read("/api/bff/v1/my-clients"); return { clients: myClientsOf(body), missing: membershipNotice(body, session) }; },
    figures,
    // What waits for this person, read as Inicio reads it (home-reads.js).
    work: waiting,
    // Without its list it fails: that there is none has to be said by the registry.
    registry: async () => [...(await read("/api/admin/client-registry")).clients],
    block: (name) => BLOCKS[name] ?? null,
    /** What each result of the CRM cost, only beside the same money and days that Anuncios shows. */
    costs: (crm, ads) => (crm?.body && ads?.totals ? crmCostsOf(crm.body, ads.totals) : null),
  };
}
