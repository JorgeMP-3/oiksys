// OikSys frame v1 · somebody's first days in Inicio, drawn: while nothing waits for them, the clients that they were given lead by their last
// work, with who works on them beside it. As soon as something waits, it is the Inicio of always (home-view.js). What is said is in first-day.js.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-first-day.js";
import PAGES from "./pages.js";
import { AGENTS, agentsView } from "./agents-model.js";
import { namePeople, noPieces, worksOf } from "./application-work.js";
import { clientPageOf } from "./client-id.js";
import { agentFace, face, logo } from "./faces.js";
import { asksToRepair, flat, ofDay } from "./home-model.js";
import { arrivalOf, calmFor, confirmedOf, factsOf, firstName, givenOf, inFront, lastPiece, lineOf, onDay, teamOf, titleOf } from "./first-day.js";
import { shot } from "./wall.js";
import { vars } from "./set-vars.js";
import { agoMoment } from "./work-dates.js";
import { isCompany } from "./known-topics.js";
import { officeStrip } from "./before-clients.js";
import { dayIn } from "./clients-context.js";

const ARRIVAL = "/api/bff/v1/my-arrival", AT_ONCE = 4;
// Nothing is so wide or so tall that the others cannot be seen. What has no picture has a sheet of its own.
const LEAST = 0.5, MOST = 2, SHEET = 0.8;
const ratio = (picture) => (picture ? Math.min(MOST, Math.max(LEAST, picture.width / picture.height)) : SHEET);

/** That somebody is not new is asked once in each browser: it does not change. */
function settled(person, storage = () => localStorage) {
  const key = "ok-settled:" + person;
  return { is() { try { return storage().getItem(key) === "1"; } catch { return false; } }, add() { try { storage().setItem(key, "1"); } catch { /* it is asked again */ } } };
}

/**
 * @param {{ data: object, read: (url: string, o?: object) => Promise<any>, home: object, people: object, clients: () => object[] | null, tried: () => boolean, clientMark: (client: object) => unknown, draw: () => void }} o
 */
export function firstDay({ data, read, home, people, clients, tried, clientMark, draw }) {
  const me = data.person?.id ?? "", timeZone = data.time_zone, known = settled(me);
  const blocks = (data.blocks ?? []).filter((one) => one.id.startsWith("app:") && one.endpoint);
  // `arrival`: undefined while it is not known, and null when they are not new, or nobody can say it.
  let arrival = !me || known.is() ? null : undefined, whole = new Set(), of = "", going = null;
  const works = new Map(), texts = new Map(), seen = { askable: [], agent: false };
  const day = () => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date()), clock = () => new Intl.DateTimeFormat("sv-SE", { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date());
  const today = () => ofDay(home.lists(), day(), home.later()).sort((a, b) => a.shows.hour.localeCompare(b.shows.hour));
  const mine = () => givenOf(clients()), front = () => inFront(mine(), today());

  async function start() {
    if (arrival === null) return false;
    arrival = await read(ARRIVAL, { timeout: 5_000 }).then(arrivalOf).then((one) => { if (!one) known.add(); return one; }, () => null);
    draw();
    return Boolean(arrival);
  }
  /** What each client has last, what is known of it and who works there: some requests at once, and one that fails only leaves out its own. */
  async function load(ids, office) {
    const found = { works: new Map(ids.map((id) => [id, []])), texts: new Map(), whole: new Set() }, jobs = [];
    for (const id of ids) {
      for (const block of blocks) jobs.push(async () => {
        const body = await read(`${block.endpoint}?client=${encodeURIComponent(id)}`).catch(() => null);
        if (!body) return;
        found.works.get(id).push(...worksOf(body, block).work);
        if (noPieces(block, id, body)) found.whole.add(id);
      });
      jobs.push(() => read(`/api/bff/v1/clients/${encodeURIComponent(id)}/context`).then((body) => found.texts.set(id, confirmedOf(body)), () => { /* they may not read it */ }));
    }
    let askable = [], agent = false;
    if (ids.length) jobs.push(() => read("/api/bff/v1/my-team").then((body) => { askable = body.people; }, () => {}));
    if (office) jobs.push(() => read(`/api/bff/v1/clients/${encodeURIComponent(office.id)}/context`).then(body => {
      found.office = { ...body, kind: "ready" };
    }, error => { if (error?.status !== 404 && error?.status !== 403) found.office = { kind: "down" }; }));
    // Without a sure answer nobody is told that they have none.
    jobs.push(() => read(AGENTS).then((body) => {
      const view = agentsView({ status: 200, body });
      if (view.kind === "ready" && view.may) agent = !view.connected.length || (!ids.length && "connected");
    }, () => {}));
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (jobs.length) await jobs.shift()(); }));
    const named = [...found.texts.values()].flat().flatMap((one) => [{ person: one.by }, { person: one.wrote }]).filter(({ person }) => person.id), said = new Map(named.map(({ person }) => [person, person.name]));
    await namePeople(read, [...[...found.works.values()].flat(), ...named]);
    for (const [person, name] of said) person.name ||= name;
    return { ...found, askable: askable.map(({ id, name }) => ({ id, name })), agent };
  }
  /** What is in front is read once, and again when their clients are others or somebody comes back. */
  function follow() {
    const ids = front().map(({ id }) => id).sort(), office = !ids.length && clients()?.find(one => isCompany(one.name));
    const now = ids.length ? ids.join() : "before:" + (office?.id ?? "");
    if (!arrival || !clients() || (!ids.length && !arrival.before) || now === of) return;
    of = now;
    const mark = going = load(ids, office);
    mark.then((found) => {
      if (mark !== going) return;
      works.clear(); texts.clear();
      for (const id of ids) { works.set(id, found.works.get(id)); if (found.texts.has(id)) texts.set(id, found.texts.get(id)); }
      ({ whole } = found);
      Object.assign(seen, { askable: found.askable, agent: found.agent, office: found.office, ready: true });
      draw();
    });
  }
  /** What an application asks to connect before it can work, that is nobody's work. */
  const repairs = () => flat(home.lists(), "mine").filter(asksToRepair);
  const calm = () => calmFor(home.lists(), data.person, home.beyond().mine, home.later());

  /** The clients that lead. */
  function lead() {
    const all = mine(), some = front(), dates = today(), now = new Date(), { invited, given } = arrival, by = invited?.by ?? null;
    const shown = some.map((client) => { const piece = lastPiece(works.get(client.id) ?? []); return { client, piece, r: ratio(piece?.picture), line: lineOf({ id: client.id, today: dates, piece, whole: whole.has(client.id), now, clock: clock(), day: day(), timeZone }) }; });
    return html`<section class="ok-lead ok-first-lead" aria-labelledby="ok-lead-title" ${vars({ "--sum": shown.reduce((sum, { r }) => sum + r, 0).toFixed(4), "--gaps": shown.length - 1 })}>
      <div class="ok-first-say"><h2 class="ok-lead-title" id="ok-lead-title" tabindex="-1">${titleOf(all, given)}</h2>
        ${by || all.length > some.length ? html`<div class="ok-first-by">${by ? html`<p>${face(people.of({ id: by.id, display_name: by.name }), "l")}<span>${T.invited(by.name)}<small>${T.when(agoMoment(invited.at, now, timeZone))}</small></span></p>` : nothing}${all.length > some.length ? html`<a href=${PAGES.clients}>${T.all(all.length)}</a>` : nothing}</div>` : nothing}</div>
      <ul class="ok-first-clients">${shown.map(({ client, piece, r, line }) => html`<li ${vars({ "--r": r.toFixed(4) })}><a href=${clientPageOf(client.id, PAGES.clients)}>
        <span class="ok-first-see">${piece ? shot(piece.picture, { whole: true }) : html`<span class="ok-first-sheet" ${vars({ "--c": client.colour?.value, "--i": client.colour?.ink })}>${client.logo ? logo(client, "l") : html`<i aria-hidden="true">${[...client.name][0]?.toUpperCase()}</i>`}</span>`}</span>
        <span class="ok-first-name">${clientMark(client)}<span><b>${client.name}</b>${line ? html`<small>${line}</small>` : nothing}</span></span></a></li>`)}</ul>
    </section>`;
  }

  const row = ({ sign, name, line, href, press, mark = nothing }) => {
    const words = html`<b>${name}</b><span class="ok-row-context"><span>${line}</span></span>`;
    return html`<li class="ok-row ok-turn" ?data-still=${!href && !press}><span class="ok-turn-see">${sign}</span>${href ? html`<a class="ok-row-main" href=${href}>${words}</a>` : press ? html`<button type="button" class="ok-row-main" @click=${press}>${words}</button>` : html`<span class="ok-row-main">${words}</span>`}${mark}</li>`;
  };
  const repairRows = (say) => repairs().map((one) => row({ ...say(one), line: one.id === "aviso.nombrar" ? T.repairs(arrival.ask && firstName(arrival.ask.name)) : one.context, href: one.href }));
  async function photo() {
    const { choosePhoto } = await import("./profile-photo.js");
    choosePhoto({ person: data.person, saved: (one) => { draw(); if (one) document.getElementById("ok-lead-title")?.focus({ preventScroll: true }); } });
  }
  /**
   * The column: who they are going to work with, and what is missing of themselves.
   * @param {{ replies: unknown, notes: unknown, trouble: unknown, late: unknown, sure: boolean, say: (row: object) => { sign: unknown, name: unknown, line: unknown } }} o  what they had asked and has been answered, what home-view.js says over any list and of what came late, whether it is known that nothing waits, and how a row is said there
   */
  function column({ replies, notes, trouble, late, sure, say }) {
    const some = front(), byId = new Map(some.map((client) => [client.id, client])), askable = seen.askable, able = new Set(askable.map(({ id }) => id));
    // Whoever has left keeps their name in what they did, and not their photo: without one, only whom they can ask is known to be here.
    const team = teamOf({ clients: some, today: today(), works, texts, ask: arrival.ask, here: (person) => able.has(person.id) || Boolean(person.photo), askable, me, now: new Date(), clock: clock(), timeZone });
    const rows = team.map(({ person, client, text, line }) => row({ sign: face(person.photo ? person : people.of({ id: person.id, display_name: person.name }), "l"), name: person.name, line,
      href: client ? clientPageOf(client, PAGES.clients, text) : null, mark: client ? clientMark(byId.get(client)) : nothing }));
    const own = [...(data.person?.photo ? [] : [row({ sign: face({ name: data.person?.name }, "l"), name: T.photo[0], line: T.photo[1], press: photo })]),
      ...(seen.agent ? [row({ sign: html`<span class="ok-first-agent">${agentFace(null, "l")}</span>`, name: T.agent[0], line: T.agent[1], href: `${PAGES.perfil}?ver=agente` })] : []), ...repairRows(say)];
    return html`<section class="ok-list-area ok-turns ok-first-team" aria-labelledby="ok-turns" aria-busy="false">${replies}<header class="ok-turns-top"><h2 id="ok-turns">${rows.length ? T.team : T.you}</h2></header>
      ${trouble}${rows.length ? html`<ul class="ok-rows">${rows}</ul>` : nothing}
      ${rows.length && (own.length || notes.length) ? html`<h3 class="ok-turns-later">${T.you}</h3>` : nothing}${notes}${own.length ? html`<ul class="ok-rows">${own}</ul>` : nothing}
      ${late === nothing ? html`<p class="ok-first-foot">${sure && !repairs().length ? T.calm : T.will}</p>` : late}</section>`;
  }
  /** What was last confirmed of those clients, each one at its text. */
  function facts() {
    const some = factsOf(front(), texts), now = new Date();
    if (!some.length) return nothing;
    return html`<section class="ok-first-known" aria-labelledby="ok-first-known"><h2 id="ok-first-known">${T.known}</h2><ul>${some.map((one) => html`<li><a href=${clientPageOf(one.client.id, PAGES.clients, one)}>${clientMark(one.client)}
      <span><b>${one.title}</b><span>${one.text}</span><small>${one.by.name ? face(one.by, "s") : nothing}<span>${T.confirmed(firstName(one.by.name), onDay(one.at, now, timeZone))}</span></small></span></a></li>`)}</ul></section>`;
  }

  return {
    start, follow, lead, column, facts,
    awaiting: () => Boolean(arrival?.before),
    before(say) {
      if (!arrival?.before || mine().length || !clients()) return null;
      const one = clients().find(item => isCompany(item.name)), answer = seen.office;
      const texts = [...answer?.texts ?? []].sort((a, b) => Date.parse(b.written_at) - Date.parse(a.written_at));
      const office = one ? officeStrip(one, texts, { people, me: data.person, day: at => dayIn(at, Date.now(), timeZone), answer, retry: () => { of = ""; follow(); } }) : nothing;
      return { home: true, arrival, names: arrival.before.givers, office, agent: seen.agent, repairs: repairRows(say) };
    },
    /** Whether they may be new and something that says it is still being read: until then nobody is told that nothing waits. */
    waits: () => arrival === undefined || Boolean(arrival && calm() && (!tried() || (clients() && (mine().length || arrival.before) && !seen.ready))),
    on: () => Boolean(arrival && seen.ready && clients() && (mine().length || arrival.before) && calm()),
    /** Somebody comes back: what was read is of before. With `sure`, nothing stays that could not be read again. */
    again(sure) { of = ""; if (sure) { going = null; works.clear(); texts.clear(); Object.assign(seen, { askable: [], agent: false, ready: false }); } },
  };
}
