// OikSys frame v1 · what Resultados remembers: the clients, the one that is open with its dates, and what the CRM and the
// ads answered about it. No screen here: whoever draws it subscribes. What is open lives in the address, so Back, a
// refresh and a copied link lead to the same figures; and in this browser stays only which one it was, for the next visit.
import { TOGETHER } from "./work-actions.js";
import { ALL, DEFAULT, adsOf, beforeOf, clientOf, clientsOf, datesOf, periodOf, placeOf, queryOf, wrongOf } from "./results-facts.js";
import { blockOf } from "./dept-model.js";
import { myClientsOf } from "./clients-model.js";
import { reportFailure } from "./report-model.js";

const SLOW = { timeout: 65_000 }, PAGES = 10, LISTS = ["stats", "alerts", "offer_alerts"];

/**
 * @param {object} o
 * @param {(url: string, o?: object) => Promise<any>} o.read  rejects with `status`, `code` and, without Plane, `connect`
 * @param {() => Promise<object>} o.session
 * @param {(href: unknown) => string | null} o.link  a link inside this person's Plane, or none
 * @param {{ report: boolean, ads: boolean }} o.may  the two parts of the page, each with its own permission
 * @param {{ search: () => string, push: (query: string) => void, replace: (query: string) => void }} o.address
 * @param {{ get: () => object | null, set: (value: object) => void }} o.memory
 */
export function createResults({ read, session, link, may, address, memory, today }) {
  const listeners = new Set(), answers = new Map();
  let state = { kind: "loading", connect: null, clients: [], place: null, wrong: { kind: may.ads ? "loading" : "absent" }, hover: null };
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };

  // ── Reading: each answer is kept by what was asked, so going back to a client is at once ──
  async function ask(key, get) {
    if (["loading", "ready"].includes(answers.get(key)?.kind)) return;
    answers.set(key, { kind: "loading" });
    set({});
    answers.set(key, await get().catch((error) => ({ kind: error.status === 409 && error.code === "plane_link_required" ? "denied" : reportFailure(error) === "ended" ? "down" : reportFailure(error) })));
    set({});
  }
  /** Every page of the lists of the ads. What does not fit in ten is said, and never taken for «there is no more». */
  async function lists(dates) {
    const all = {};
    let cursors = {}, more = false;
    for (let page = 0; page < PAGES; page++) {
      const answer = await read("/api/sections/paid?" + new URLSearchParams({ ...dates, ...cursors }), SLOW);
      if (answer?.schema_version !== "nexo-paid.v1") throw Object.assign(new Error("paid_invalid"), { status: 502 });
      for (const name of LISTS) if (!page || cursors["cursor_" + name]) { const block = blockOf(answer[name]); all[name] = block.kind === "down" ? answer[name] : { items: [...(all[name]?.items ?? []), ...block.items] }; }
      cursors = Object.fromEntries(LISTS.filter((name) => answer.next_cursor?.[name] && (!page || cursors["cursor_" + name])).map((name) => ["cursor_" + name, answer.next_cursor[name]]));
      more = Object.keys(cursors).length > 0;
      if (!more) break;
    }
    return { ...all, more };
  }
  const adsKey = ({ from, to }) => `ads ${from} ${to}`;
  const readAds = (dates) => ask(adsKey(dates), async () => { const answer = await lists(dates), block = blockOf(answer.stats); return block.kind === "down" ? { kind: "down" } : { kind: "ready", items: block.items, more: answer.more }; });
  const asked = (place) => { const before = place.before ?? beforeOf(place.dates); return { project_id: clientOf(state.clients, place.client)?.project, ...place.dates, compare_from: before.from, compare_to: before.to, granularity: place.series === "week" ? "week" : "day" }; };
  const shapeOf = (value) => ({ kind: "ready", report: value?.report ?? null, unavailable: (value?.unavailable ?? []).some((part) => part.dimension === "comercial") });
  const readReport = (params) => ask("report " + JSON.stringify(params), async () => {
    const get = (own) => read("/api/sections/results?" + new URLSearchParams(own), SLOW);
    // Too large by days: the same report by weeks.
    try { return shapeOf(await get(params)); } catch (error) {
      if (reportFailure(error) !== "too-big" || params.granularity === "week") throw error;
      return { ...shapeOf(await get({ ...params, granularity: "week" })), weekly: true };
    }
  });
  /**
   * What is wrong goes before the figures, and the figures wait for it so as not to move; but only two seconds. `late`: the
   * figures are already on screen, and the place of what is wrong stays even with nothing in it.
   */
  async function readWrong({ late = false } = {}) {
    set({ wrong: { kind: "loading", late } });
    const limit = setTimeout(() => set({ wrong: { ...state.wrong, late: true } }), TOGETHER);
    const wrong = await lists({}).then((answer) => ({ kind: "ready", more: answer.more, ...wrongOf(answer, link) }), (error) => ({ kind: error.status === 403 ? "absent" : "down" }));
    clearTimeout(limit);
    set({ wrong: { ...wrong, late: state.wrong.late } });
  }
  function readOpen() {
    const { place } = state;
    if (may.ads) { readAds(place.dates); readAds(place.before ?? beforeOf(place.dates)); }
    if (may.report && place.client !== ALL && clientOf(state.clients, place.client)) readReport(asked(place));
  }

  // ── What is open ──
  const remember = ({ client, dates, before }) => { const key = periodOf({ dates, before }, today()); memory.set({ client, ...(key === "other" ? { dates, before } : { key }) }); };
  function go(change, { quiet = false } = {}) {
    const place = { ...state.place, ...change }, query = queryOf(place);
    if (query === address.search()) return;
    quiet ? address.replace(query) : address.push(query);
    remember(place);
    // Another client or other dates are drawn from the beginning: there is no place to keep.
    set({ kind: "ready", place, hover: null, ...(quiet || state.wrong.kind === "loading" ? {} : { wrong: { ...state.wrong, late: false } }) });
    readOpen();
  }
  /** The address says it; without one, the last thing this person saw here; and the first time, the first client. */
  function arrive() {
    const day = today(), own = placeOf(address.search(), day), last = memory.get() ?? {};
    const known = (id) => (id === ALL ? may.ads && state.clients.length > 1 : Boolean(clientOf(state.clients, id)));
    const client = own.client ?? (known(last.client) ? last.client : may.report || state.clients.length === 1 ? state.clients[0].id : ALL);
    const kept = last.dates && beforeOf(last.dates) ? { dates: last.dates, before: last.before ?? null } : { dates: datesOf(last.key ?? DEFAULT, day), before: null };
    const place = { ...own, client: clientOf(state.clients, client)?.id ?? client, ...(own.dates ? {} : kept) };
    if (!known(place.client)) return set({ kind: "unknown", place });
    address.replace(queryOf(place));
    remember(place);
    set({ kind: "ready", place, hover: null });
    readOpen();
  }
  async function start() {
    set({ kind: "loading" });
    if (!may.report && !may.ads) return set({ kind: "denied" });
    if (may.ads) readWrong();
    let who, registry;
    try { [who, registry] = await Promise.all([session(), read("/api/bff/v1/my-clients").then(myClientsOf, () => [])]); } catch { return set({ kind: "down" }); }
    const clients = clientsOf(Array.isArray(who.user?.projects) ? who.user.projects : [], registry);
    if (!clients.length) return set(who.plane_connected === false ? { kind: who.plane_connectable === true ? "connect" : "ask" } : { kind: who.plane_connected === true && who.user?.plane_role == null ? "down" : "none" });
    set({ clients });
    arrive();
  }

  const ads = (client) => {
    const { place } = state, now = answers.get(adsKey(place.dates)), before = answers.get(adsKey(place.before ?? beforeOf(place.dates)));
    if (!now || now.kind !== "ready") return { kind: now?.kind ?? "loading", groups: [] };
    if (before?.kind === "loading" || !before) return { kind: "loading", groups: [] };
    const groups = adsOf(client, now.items, before.items ?? []);
    return { kind: groups.length ? "ready" : now.more ? "down" : "empty", groups };
  };
  return {
    start, go, ads, may,
    state: () => state, client: () => clientOf(state.clients, state.place?.client),
    report: () => answers.get("report " + JSON.stringify(asked(state.place))) ?? { kind: "loading" },
    period: () => periodOf(state.place, today()), before: () => state.place.before ?? beforeOf(state.place.dates),
    datesOf: (key) => datesOf(key, today()), choosePeriod: (key) => go({ dates: datesOf(key, today()), before: null }),
    href: (change) => queryOf({ ...state.place, ...change }), hrefOf: (key) => queryOf({ ...state.place, dates: datesOf(key, today()), before: null }),
    hover: (slot) => slot !== state.hover && set({ hover: slot }),
    retry: () => { readOpen(); if (state.wrong.kind === "down") readWrong({ late: true }); },
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => state.clients.length && arrive(),
  };
}
