// OikSys frame v1 · what is around the one that leads in Inicio: the hours of today, the clients by their latest work, what was done
// since yesterday and the applications. Each block is there only when it has something to say, and none of them moves the list.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import I from "./es-home.js";
import PAGES from "./pages.js";
import { worksOf } from "./application-work.js";
import { clientPageOf } from "./client-id.js";
import { flat } from "./home-model.js";
import { shot, wall } from "./wall.js";
import { vars } from "./set-vars.js";
import { forDay, namedDay, shortDay } from "./work-dates.js";
import { icon, plain } from "./work-controls.js";

// The day of a company, and how many of each thing are in one look. What an application sends stays there.
const FROM = 9, TO = 20, FIVE = 5, AT_ONCE = 2, APPS = 10;
const hoursOf = (text) => Number(text.slice(0, 2)) + Number(text.slice(3, 5)) / 60;
/** Where each hour of today goes, from 0 to 100, and in which line: two that are close do not cover each other. */
export function rulerOf(rows, now, gap = 24) {
  const all = rows.map((row) => ({ row, at: hoursOf(row.shows.hour) })).sort((a, b) => a.at - b.at), from = Math.min(FROM, ...all.map(({ at }) => Math.floor(at))), to = Math.max(TO, ...all.map(({ at }) => Math.ceil(at))), place = (at) => Math.round((at - from) / (to - from) * 1000) / 10;
  const ends = [], events = all.map(({ row, at }) => { const left = Math.min(place(at), 100 - gap), found = ends.findIndex((end) => left >= end), lane = found < 0 ? ends.length : found; ends[lane] = left + gap; return { row, at: place(at), left, lane }; });
  return { hours: Array.from({ length: to - from + 1 }, (_, i) => ({ hour: from + i, at: place(from + i) })), events, lanes: ends.length, now: now >= from && now <= to ? place(now) : null };
}

/**
 * The clients that come first: whoever has something now, in the order of Inicio, and then the rest as they came.
 * @param {{ id: string, name: string }[]} clients
 */
export function firstClients(clients, rows, many = FIVE) {
  const now = [...new Set(rows.map(({ client }) => client?.id).filter(Boolean))].flatMap((id) => clients.find((one) => one.id === id) ?? []);
  return [...now, ...clients.filter((one) => !now.includes(one))].slice(0, many);
}
/** The line under a client: the first of these that is true, and nothing when nothing is known. */
export function lineOfClient({ rows, today, works }) {
  const dated = rows.find((row) => row.shows?.hour && row.due >= row.today), late = rows.find((row) => row.urgency === "late"), pieces = rows.filter((row) => row.shows?.picture), others = rows.filter((row) => !row.shows?.hour);
  if (dated && dated.due === today) return I.has.date(namedDay(dated.due, today), dated.shows.hour);
  if (late) return late.kind === "work" ? I.has.late(forDay(late.due, late.today)) : I.has.piece(pieces.length || 1);
  if (pieces.length) return I.has.piece(pieces.length);
  if (others.length) return I.has.other(others.length);
  if (dated) return I.has.date(namedDay(dated.due, today), dated.shows.hour);
  return works === "none" ? I.has.nothing : "";
}

/** @param {{ home: object, data: object, read: (url: string) => Promise<any>, draw: () => void, clients: () => { id: string, name: string }[] | null, openPieces: (series: object[], key: string) => unknown }} o */
export function beside({ home, data, read, draw, clients, openPieces }) {
  const applications = (data.catalogue?.find((group) => group.id === "applications")?.items ?? []), tools = (data.catalogue?.find((group) => group.id === "tools")?.items ?? []), blocks = (data.blocks ?? []).filter((one) => one.id.startsWith("app:") && one.endpoint);
  // The latest work of each client: a picture, "none" when every application has said that there is none, or null while nobody knows.
  const works = new Map(), queue = [];
  let going = 0;
  const everyRow = () => { const lists = home.lists(); return [...flat(lists, "mine"), ...lists.coming, ...home.later()]; };
  /** What is already here is not asked for again: the piece that waits, or the one that was done last. */
  const seenOf = (id, rows) => rows.find((row) => row.client?.id === id && row.shows?.picture)?.shows.picture ?? home.recent().find((one) => one.client?.id === id && one.picture)?.picture ?? null;
  async function workOf(id) {
    let whole = true;
    for (const { endpoint, href } of blocks) {
      const found = await read(`${endpoint}?client=${encodeURIComponent(id)}`).then((body) => worksOf(body, { endpoint, href }).work, () => { whole = false; return []; }), picture = found.find((one) => one.picture)?.picture;
      if (picture) return picture;
    }
    return whole ? "none" : null;
  }
  function next() {
    while (going < AT_ONCE && queue.length) {
      const id = queue.shift();
      going++;
      workOf(id).then((found) => works.set(id, found)).finally(() => { going--; draw(); next(); });
    }
  }
  const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone }).format(new Date()), clock = () => new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone, hour: "2-digit", minute: "2-digit" }).format(new Date());

  function day(rows) {
    const dates = rows.filter((row) => row.shows?.hour && row.due === today());
    if (!dates.length) return nothing;
    const now = clock(), ruler = rulerOf(dates, hoursOf(now));
    return html`<section class="ok-day" aria-labelledby="ok-day"><h2 id="ok-day">${I.day}<small>${I.dates(dates.length)}</small></h2>
      <div class="ok-ruler" ${vars({ "--lanes": ruler.lanes })}>
        <span class="ok-ruler-line" aria-hidden="true"></span>${ruler.now === null ? nothing : html`<span class="ok-ruler-past" aria-hidden="true" ${vars({ "--at": `${ruler.now}%` })}></span>`}
        ${ruler.hours.map(({ hour, at }) => html`<span class="ok-ruler-hour" aria-hidden="true" ${vars({ "--at": `${at}%` })}>${hour}</span>`)}
        ${ruler.now === null ? nothing : html`<time class="ok-ruler-now" datetime=${now} ${vars({ "--at": `${ruler.now}%` })}>${now}</time>`}
        <ul>${ruler.events.map(({ row, at, left, lane }) => html`<li ${vars({ "--at": `${at}%`, "--left": `${left}%`, "--lane": lane })}><a href=${row.href} @click=${(event) => { if (plain(event)) { event.preventDefault(); home.go({ view: "mine", open: row.key }); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } }}><b>${row.shows.hour}</b><span>${row.shows.name}${row.client?.name ? html`<small>${row.client.name}</small>` : nothing}</span></a></li>`)}</ul>
      </div></section>`;
  }
  function their(rows) {
    const all = clients();
    if (!all?.length) return nothing;
    const first = firstClients(all, rows), now = today();
    return html`<section class="ok-theirs" aria-labelledby="ok-theirs"><h2 id="ok-theirs">${I.clients}${all.length > first.length ? html`<a href=${PAGES.clients}>${I.allClients(all.length)}</a>` : nothing}</h2><ul>${first.map((one) => {
      const own = rows.filter((row) => row.client?.id === one.id), found = seenOf(one.id, rows) ?? works.get(one.id), picture = found && found !== "none" ? found : null, letter = [...one.name][0]?.toUpperCase(), line = lineOfClient({ rows: own, today: now, works: found });
      return html`<li><a href=${clientPageOf(one.id, PAGES.clients)}><span class="ok-theirs-see" ?data-wide=${picture && picture.width >= picture.height}>${picture ? shot({ ...picture, alt: "" }) : html`<i aria-hidden="true">${letter}</i>`}</span><b>${one.name}</b>${line ? html`<small>${line}</small>` : nothing}</a></li>`;
    })}</ul></section>`;
  }
  function recent() {
    const all = home.recent().filter((one) => one.picture).slice(0, FIVE);
    if (!all.length) return nothing;
    const series = all.map((one) => ({ ...one, label: one.app })), now = today(), of = (at) => new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone }).format(new Date(at));
    return html`<section class="ok-recent" aria-labelledby="ok-recent"><h2 id="ok-recent">${I.recent(all.map((one) => one.state))}</h2>${wall(all.map((one) => ({ ...one, line: I.was(one.state, shortDay(of(one.at), now)) })), { open: (key) => openPieces(series, key) })}</section>`;
  }
  function programs() {
    const all = [...applications, ...tools];
    if (!all.length) return nothing;
    const lists = home.lists(), waits = (id) => flat(lists, "mine").filter((row) => row.source === "app:" + id).length;
    return html`<section class="ok-programs" aria-labelledby="ok-programs"><h2 id="ok-programs">${I.applications}</h2><ul>${all.slice(0, APPS).map((one) => { const n = waits(one.id), line = n ? I.waiting(n) : one.about; return html`<li><a href=${one.href} target=${one.out ? "_blank" : nothing} rel=${one.out ? "noopener" : nothing}><span class="ok-programs-sign">${icon(one.icon)}</span><span><b>${one.label}</b>${line ? html`<small>${line}</small>` : nothing}</span></a></li>`; })}
      <li><a href=${PAGES.all}><span class="ok-programs-sign is-all">${icon("apps")}</span><span><b>${I.all}</b><small>${I.allAbout}</small></span></a></li></ul></section>`;
  }
  return {
    draw() { if (!home.state().together) return nothing; const rows = everyRow(); return html`${day(rows)}${their(rows)}${recent()}${programs()}`; },
    /** After the rows are in sight, and only for the clients that are: the latest work of whoever has none here. */
    follow() {
      const all = clients();
      if (!home.state().together || home.waits() || !all?.length || !blocks.length) return;
      const rows = everyRow();
      for (const { id } of firstClients(all, rows)) if (!works.has(id) && !seenOf(id, rows)) { works.set(id, null); queue.push(id); }
      next();
    },
    /** What was read of each client is asked for again when somebody comes back. */
    again() { works.clear(); queue.length = 0; },
  };
}
