// OikSys frame v1 · what Resultados remembers: the clients, the one that is open with its dates, and what the CRM and the
// ads answered about it. No screen here: whoever draws it subscribes. What is open lives in the address, so Back, a
// refresh and a copied link lead to the same figures; and in this browser stays only which one it was, for the next visit.
import { TOGETHER } from "./work-actions.js";
import { ALL, DEFAULT, adsOf, beforeOf, clientOf, clientsOf, datesOf, othersOf, periodOf, placeOf, queryOf, wrongOf } from "./results-facts.js";
import { blockOf } from "./dept-model.js";
import { myClientsOf } from "./clients-model.js";
import { planeLinkNeeded } from "./plane-link.js";
import { reportFailure } from "./report-model.js";
import { better } from "./better.js";

const SLOW = { timeout: 65_000 }, PAGES = 10;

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
  let state = { kind: "loading", connect: null, clients: [], place: null, wrong: { kind: may.ads ? "loading" : "absent" }, lacks: null, hover: null };
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };

  /** Without the link to Plane nothing here can be read: it is not a failure to try again, but something to do once. */
  function unlinked(error) {
    const need = planeLinkNeeded(error);
    if (need) set({ kind: need.connect ? "connect" : "ask", connect: need.connect });
    return Boolean(need);
  }

  // ── Reading: each answer is kept by what was asked, so going back to a client is at once ──
  /** Trying again never leaves less than there was: what had been read stays until something fuller comes. */
  const fuller = (came, had, list) => (had && (came.kind === "down" || (came.kind === "ready" && came.cut && came[list].length < had[list].length)) ? had : came);
  /** `again`: somebody asks to try again, and then an answer that came cut is read again too. */
  async function ask(key, get, again = false) {
    const last = answers.get(key), had = last?.kind === "ready" ? last : null;
    if (last?.kind === "loading" || last?.again || (had && !(again && had.cut))) return;
    answers.set(key, had ? { ...had, again: true } : { kind: "loading" });
    set({});
    answers.set(key, fuller(await get().catch((error) => ({ kind: unlinked(error) ? "down" : reportFailure(error) })), had, "items"));
    set({});
  }
  /**
   * Every page of these lists of the ads. What does not fit in ten is said, and so is a page that fails after the first:
   * what had been read stays, and is never taken for «there is no more». `cut`: it failed, so trying again may bring it.
   */
  async function lists(dates, names) {
    const all = {};
    let cursors = {}, cut = false;
    for (let page = 0; page < PAGES; page++) {
      let answer;
      try {
        answer = await read("/api/sections/paid?" + new URLSearchParams({ ...dates, ...cursors }), SLOW);
        if (answer?.schema_version !== "nexo-paid.v1") throw Object.assign(new Error("paid_invalid"), { status: 502 });
      } catch (error) { if (!page) throw error; cut = true; break; }
      const next = {};
      for (const name of names) if (!page || cursors["cursor_" + name]) {
        const block = blockOf(answer[name]);
        if (block.kind !== "down") all[name] = { items: [...(all[name]?.items ?? []), ...block.items] };
        else if (page) cut = true;
        else all[name] = answer[name];
        if (block.kind !== "down" && answer.next_cursor?.[name]) next["cursor_" + name] = answer.next_cursor[name];
      }
      cursors = next;
      if (!Object.keys(cursors).length) break;
    }
    return { ...all, cut, more: cut || Object.keys(cursors).length > 0 };
  }
  const adsKey = ({ from, to }) => `ads ${from} ${to}`;
  const readAds = (dates, again) => ask(adsKey(dates), async () => { const answer = await lists(dates, ["stats"]), block = blockOf(answer.stats); return block.kind === "down" ? { kind: "down" } : { kind: "ready", items: block.items, more: answer.more, cut: answer.cut }; }, again);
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
    const had = late && state.wrong.kind === "ready" ? state.wrong : null;
    set({ wrong: had ? { ...had, again: true, late } : { kind: "loading", late } });
    const limit = setTimeout(() => set({ wrong: { ...state.wrong, late: true } }), TOGETHER);
    const wrong = fuller(await lists({}, ["alerts", "offer_alerts"]).then((answer) => ({ kind: "ready", more: answer.more, cut: answer.cut, ...wrongOf(answer, link) }), (error) => ({ kind: unlinked(error) ? "loading" : error.status === 403 ? "absent" : "down" })), had, "rows");
    clearTimeout(limit);
    set({ wrong: { ...wrong, late: state.wrong.late } });
    // They could read the ads when the page was made and no longer can: «Todos los clientes» is only of the ads.
    if (wrong.kind !== "absent") return;
    if (!may.report) return set({ kind: "denied" });
    if (state.place?.client === ALL && state.clients.length) go({ client: state.clients[0].id }, { quiet: true });
    else if (state.lacks) set({ kind: state.lacks });
  }
  function readOpen(again = false) {
    const { place } = state;
    if (sees()) { readAds(place.dates, again); readAds(place.before ?? beforeOf(place.dates), again); }
    if (may.report && place.client !== ALL && clientOf(state.clients, place.client)) readReport(asked(place));
  }

  // ── What is open ──
  /** Whether this person reads the ads: their menu says so, and the server has not said otherwise. */
  const sees = () => may.ads && state.wrong.kind !== "absent";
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
    const known = (id) => (id === ALL ? sees() && state.clients.length !== 1 : Boolean(clientOf(state.clients, id)));
    // «Todos» is not of everybody: a link to it opens for the others the client they would see without one.
    const asked = own.client === ALL && !known(ALL) ? null : own.client;
    // Without the list of clients there is still what the ads say of all of them, and the address waits for the list to come back.
    const client = state.lacks ? ALL : asked ?? (known(last.client) ? last.client : may.report || state.clients.length === 1 ? state.clients[0].id : ALL);
    const kept = last.dates && beforeOf(last.dates) ? { dates: last.dates, before: last.before ?? null } : { dates: datesOf(last.key ?? DEFAULT, day), before: null };
    const place = { ...own, client: clientOf(state.clients, client)?.id ?? client, ...(own.dates ? {} : kept) };
    if (!known(place.client)) return set({ kind: "unknown", place });
    if (!state.lacks) { address.replace(queryOf(place)); remember(place); }
    set({ kind: "ready", place, hover: null });
    readOpen();
  }
  async function start() {
    set({ kind: "loading", lacks: null });
    if (!may.report && !may.ads) return set({ kind: "denied" });
    if (may.ads) readWrong();
    let who, registry;
    try { [who, registry] = await Promise.all([session(), read("/api/bff/v1/my-clients").then(myClientsOf, () => [])]); } catch { return set({ kind: "down" }); }
    const clients = clientsOf(Array.isArray(who.user?.projects) ? who.user.projects : [], registry);
    if (["connect", "ask", "denied"].includes(state.kind)) return;
    if (!clients.length && who.plane_connected === false) return set({ kind: who.plane_connectable === true ? "connect" : "ask" });
    // `apart`: they have clients, given in the portal, and are in the project of none: what is read here is of the projects.
    const lacks = clients.length ? null : who.plane_connected === true && who.user?.plane_role == null ? "down" : registry.length ? "apart" : "none";
    set({ clients, lacks });
    if (lacks && !sees()) return set({ kind: lacks });
    arrive();
  }

  const ads = (client) => {
    if (!sees()) return { kind: "absent", groups: [] };
    const { place } = state, now = answers.get(adsKey(place.dates)), before = answers.get(adsKey(place.before ?? beforeOf(place.dates)));
    if (!now || now.kind !== "ready") return { kind: now?.kind ?? "loading", groups: [] };
    if (before?.kind === "loading" || !before) return { kind: "loading", groups: [] };
    // `lost`: its period before did not come, which is not the same as having nothing before. A currency can lack it and another not.
    const groups = adsOf(client, now.items, before.items ?? [], better("figures") ? { now: place.dates, before: place.before ?? beforeOf(place.dates) } : null).map((group) => ({ ...group, lost: before.kind !== "ready" || Boolean(before.more && group.alone) }));
    // What this client lacks is on its way again: what it has stays, and it is not said meanwhile that it did not come.
    if (groups.length ? before.again && groups.every((group) => group.lost) : now.cut && now.again) return { kind: "loading", groups: [] };
    return { kind: groups.length ? "ready" : now.cut ? "down" : now.more ? "more" : "empty", groups, lost: !before.again && groups.some((group) => group.lost) };
  };
  return {
    start, go, ads, may,
    /** The projects with figures that are not in the list of clients, and whether there are more than could be read. */
    others: () => (sees() ? othersOf(answers.get(adsKey(state.place.dates))?.items ?? [], state.clients) : []),
    more: () => Boolean(answers.get(adsKey(state.place.dates))?.more),
    /** Some of them did not come, and nobody is asking for them again yet. */
    cut: () => { const now = answers.get(adsKey(state.place.dates)); return Boolean(now?.cut && !now.again); },
    state: () => state, client: () => clientOf(state.clients, state.place?.client),
    report: () => answers.get("report " + JSON.stringify(asked(state.place))) ?? { kind: "loading" },
    period: () => periodOf(state.place, today()), before: () => state.place.before ?? beforeOf(state.place.dates),
    datesOf: (key) => datesOf(key, today()), choosePeriod: (key) => go({ dates: datesOf(key, today()), before: null }),
    href: (change) => queryOf({ ...state.place, ...change }), hrefOf: (key) => queryOf({ ...state.place, dates: datesOf(key, today()), before: null }),
    hover: (slot) => slot !== state.hover && set({ hover: slot }),
    retry: () => { const { kind, cut, lost, again } = state.wrong; readOpen(true); if (kind === "down" || (kind === "ready" && !again && (cut || lost.length))) readWrong({ late: true }); },
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => state.place && ["ready", "unknown"].includes(state.kind) && arrive(),
  };
}
