// OikSys frame v1 · what Clientes asks each application for, and the shape in which it is drawn. Every read is one that
// exists today, and each owner checks its own permission. What the answers mean is in clients-model.js. No DOM here.
import { applicationRows } from "./home-model.js";
import { batchAnswers, batchMissing } from "./inicio-model.js";
import { ADS_SHOWN, adsBlockOf, adsDatesOf, adsOf, attentionOf, commonPeriodOf, crmBlockOf, crmCostsOf, everyDenied, listFigures, myClientsOf, membershipNotice, periodOf, totalsOf } from "./clients-model.js";
import { namePeople, noPieces, worksOf } from "./application-work.js";
import { AGENT_READS, readsOf } from "./agent-reads.js";
import { readContext } from "./clients-context.js";
import { colleaguesOf } from "./client-readers.js";
import { readCard } from "./client-card.js";

const ADS = "/api/anuncios/v1", ADS_PERIOD = "last_30_days";
const failed = (status, code) => Object.assign(new Error(code), { status, code });

/**
 * @param {(url: string, o?: object) => Promise<any>} read  rejects with `status` and `code`
 * @param {object[]} [blocks]  the blocks of a client this person has, also the ones of the applications of the installation
 * @param {ReturnType<typeof import("./home-reads.js").homeReads>} [work]
 * @param {boolean} [manages]  whether this person administers: who may not read what is known is told where that is given
 */
export function clientReads({ read, blocks = [], work = { sources: {} }, session = null, manages = false }) {
  const id = (client) => encodeURIComponent(client.id);
  // Who Anuncios has, once the list has asked for it. An open client asks only for what is its own, and not for this.
  let inAds = null;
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
  /** Each block: its read for one client and one period. */
  const BLOCKS = {
    // An empty task list says nothing about which clients the person has in Tareas. Refresh even on returning to the same card.
    "app:plane-tasks": { current: true, read: async (client) => {
      const body = await read("/api/bff/v1/my-permissions");
      if (body?.schema_version !== "oiksys.bff-my-permissions.v1" || !Array.isArray(body.apps)) throw failed(502, "permissions_invalid");
      const tasks = body.apps.find(app => app?.id === "plane-tasks"), scope = tasks?.actions?.leer;
      if (tasks && (tasks.per_client !== true || typeof scope?.all !== "boolean" || !Array.isArray(scope.clients))) throw failed(502, "permissions_invalid");
      return { kind: "omit", refused: !scope?.all && !scope?.clients.includes(client.id) };
    } },
    // What the company knows of the client, without a period. Whoever may not read it has no block, unless they administer.
    context: { read: (client) => readContext(read, client.id).catch((error) => { if (manages && error.status === 403) return { kind: "denied" }; throw error; }) },
    // Only the open client's page needs this, independently of the read of its texts.
    colleagues: { current: true, read: async (client) => colleaguesOf(await read(`/api/bff/v1/clients/${id(client)}/colleagues`), client.id) },
    // Its logo, its colour, what it is and who to talk to there: the page begins with it, and it is never a block of its own.
    card: { read: (client) => readCard(read, client.id) },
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
  };
  for (const block of blocks) {
    const { id: key, endpoint, href } = block;
    if (!key.startsWith("app:") || !endpoint) continue;
    BLOCKS[key] = { read: async (client) => {
      const body = await read(`${endpoint}?client=${id(client)}`);
      if (body?.schema_version !== "oiksys-work.v1" || body.client_id !== client.id || !Array.isArray(body.items) || body.items.some((item) => typeof item?.label !== "string" || typeof item.text !== "string")) throw failed(502, "application_invalid");
      if (!body.items.length) return { kind: "omit", ...(noPieces(block, client.id, body) ? { empty: true } : {}) };
      // `items`, in words, is what every application sends. `work`, the same with its picture, only the ones that have learnt it.
      const seen = worksOf(body, { endpoint, href });
      await namePeople(read, seen.work);
      return { kind: "ready", items: body.items, ...(seen.work.length ? seen : {}) };
    } };
  }
  // Inicio says who comes today. The calendar also shows the next visit of each client in one read.
  const calendar = blocks.find((one) => one.id === "app:appointments" && one.endpoint === "/api/citas/v1/cliente");
  async function coming() {
    const body = await read("/api/citas/v1/lista?dias=31");
    if (!Array.isArray(body?.items) || typeof body.today !== "string") throw failed(502, "appointments_invalid");
    const items = body.items.filter((visit) => visit.date > body.today && !visit.arrived).map(({ client, id, reason, date, time }) =>
      ({ client: { id: client }, id, title: reason || time, due: date, time }));
    const rows = applicationRows({ schema_version: "oiksys-work.v1", items }, { ...calendar, id: "appointments" });
    const first = new Map();
    for (const row of rows) {
      if (!row.shows.hour || !row.due) throw failed(502, "appointments_invalid");
      const before = first.get(row.client.id);
      if (!before || row.due + row.shows.hour < before.due + before.row.shows.hour) {
        first.set(row.client.id, { key: row.key, row, due: row.due, today: body.today, title: row.title, place: "coming" });
      }
    }
    return first;
  }
  return {
    coming: calendar && work.sources[calendar.id] ? coming : null,
    clients: async () => { inAds = null; const body = await read("/api/bff/v1/my-clients"); return { clients: myClientsOf(body), missing: membershipNotice(body, session) }; },
    async contacts() {
      const body = await read("/api/bff/v1/my-contacts"), rows = body?.contacts;
      if (body?.schema_version !== "oiksys.my-contacts.v1" || !Array.isArray(rows)) throw failed(502, "contacts_invalid");
      const byClient = new Map();
      for (const { client_id, name, role, phone, email } of rows) {
        if (typeof client_id !== "string" || !name || typeof name !== "string" || ![role, phone, email].every((v) => v === null || typeof v === "string")) throw failed(502, "contacts_invalid");
        if (!byClient.has(client_id)) byClient.set(client_id, []);
        byClient.get(client_id).push({ name, role, phone, email });
      }
      const may = body.may_write;
      if (!Array.isArray(may) || !may.every((id) => typeof id === "string")) throw failed(502, "contacts_invalid");
      return { of: byClient, writes: new Set(may) };
    },
    async archived() {
      const body = await read("/api/bff/v1/archived-clients");
      if (body?.schema_version !== "oiksys.archived-clients.v1" || !Array.isArray(body.clients)) throw failed(502, "archive_invalid");
      return body.clients;
    },
    figures,
    // What waits for this person, read as Inicio reads it (home-reads.js).
    work: work.sources,
    // Without its list it fails: that there is none has to be said by the registry.
    registry: async () => [...(await read("/api/admin/client-registry")).clients],
    block: (name) => BLOCKS[name] ?? null,
    /** What each result of the CRM cost, only beside the same money and days that Anuncios shows. */
    costs: (crm, ads) => (crm?.body && ads?.totals ? crmCostsOf(crm.body, ads.totals) : null),
  };
}
