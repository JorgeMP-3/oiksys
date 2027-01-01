// OikSys frame v1 · what is around the one that leads in Inicio: the hours of today, the clients by their latest work, what was done
// since yesterday and the applications. Each block is there only when it has something to say, and none of them moves the list.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import I from "./es-home.js";
import F from "./es-first-day.js";
import PAGES from "./pages.js";
import { noPieces, worksOf } from "./application-work.js";
import { clientPageOf, refsOf } from "./client-id.js";
import { asksToRepair, byClient, flat, notedBy, ofDay } from "./home-model.js";
import { isCompany } from "./known-topics.js";
import { logoOf } from "./office-logo.js";
import { shot, wall } from "./wall.js";
import { vars } from "./set-vars.js";
import { shortDay } from "./work-dates.js";
import { FIVE, firstClients, hoursOf, lineOfClient, rulerOf } from "./home-around.js";
import { icon, plain, programIcon } from "./work-controls.js";

// How many of each thing are in one look.
const AT_ONCE = 2, APPS = 10;
// From this proportion a picture is cut at the right, as a page that goes on; any other one is seen whole.
const WIDE = 1.2;
/** A program of outside is said by its address, and not by words. */
const isAddress = (line) => /^[^\s]+\.[^\s]+$/.test(line);
/** What an application is for, in the first words of its own line. */
const briefly = (about) => /^[^,.;:(]*/.exec(about ?? "")[0].trim();
/** The logo of a client, or its first letter over its colour. Its name goes beside it, in words. */
export function clientMark(client) {
  const logo = logoOf(client), { name, colour } = client;
  return html`<span class="ok-client-mark" title=${name} aria-hidden="true" ${vars({ "--c": logo ? null : colour?.value, "--i": logo ? null : colour?.ink })}>${logo ? html`<img src=${logo.src} width=${logo.width} height=${logo.height} alt="" data-on=${logo.on} decoding="async" @error=${(event) => event.target.remove()}>` : [...name][0].toUpperCase()}</span>`;
}
/** @param {{ home: object, data: object, read: (url: string) => Promise<any>, draw: () => void, clients: () => { id: string, name: string }[] | null, openPieces: (series: object[], key: string) => unknown }} o */
export function beside({ home, data, read, draw, clients, openPieces }) {
  const applications = (data.catalogue?.find((group) => group.id === "applications")?.items ?? []), tools = (data.catalogue?.find((group) => group.id === "tools")?.items ?? []), blocks = (data.blocks ?? []).filter((one) => one.id.startsWith("app:") && one.endpoint);
  // The latest work of each client: a picture, "none" when Campañas has confirmed it, or null while nobody knows.
  const works = new Map(), queue = [];
  let going = 0;
  // Use the directory's client matches, including a signal shared by several clients and an unambiguous name alone.
  const everyRow = () => {
    const lists = home.lists(), rows = new Map([...flat(lists, "mine"), ...lists.coming].map((row) => [row.key, row]));
    const out = [];
    for (const [id, items] of byClient(lists, clients() ?? [])) {
      for (const { key, pending } of items) if (rows.has(key)) out.push({ ...rows.get(key), client: { id }, pending });
    }
    return out;
  };
  /** What is already here is not asked for again: the piece that waits, or the one that was done last. */
  const seenOf = (id, rows) => rows.find((row) => row.client?.id === id && row.shows?.picture)?.shows.picture ?? home.recent().find((one) => one.client?.id === id && one.picture)?.picture ?? null;
  async function workOf(id) {
    let empty = false;
    for (const block of blocks) {
      const body = await read(`${block.endpoint}?client=${encodeURIComponent(id)}`).catch(() => null);
      if (!body) continue;
      const picture = worksOf(body, block).work.find((one) => one.picture)?.picture;
      if (picture) return picture;
      empty ||= noPieces(block, id, body);
    }
    return empty ? "none" : null;
  }
  function next() {
    while (going < AT_ONCE && queue.length) {
      const id = queue.shift();
      going++;
      workOf(id).then((found) => works.set(id, found)).finally(() => { going--; draw(); next(); });
    }
  }
  const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone }).format(new Date()), clock = () => new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone, hour: "2-digit", minute: "2-digit" }).format(new Date());

  const lookOf = (client) => { const { logo, colour } = clients()?.find(({ id }) => id === client.id) ?? {}; return { logo, colour }; };
  /** `begins`: in their first days the appointments are of their clients, and none of theirs to be answered here. */
  function day(begins) {
    const dates = ofDay(home.lists(), today(), home.later());
    if (!dates.length) return nothing;
    const now = clock(), ruler = rulerOf(dates, hoursOf(now));
    return html`<section class="ok-day" aria-labelledby="ok-day"><h2 id="ok-day">${I.day}<small>${(begins ? F : I).dates(dates.length)}</small></h2>
      <div class="ok-ruler" ${vars({ "--lanes": ruler.lanes })}>
        <span class="ok-ruler-line" aria-hidden="true"></span><span class="ok-ruler-past" aria-hidden="true" ${vars({ "--at": `${ruler.past}%` })}></span>
        ${ruler.hours.map(({ hour, at }) => html`<span class="ok-ruler-hour" aria-hidden="true" ${vars({ "--at": `${at}%` })}>${hour}</span>`)}
        ${ruler.now === null ? nothing : html`<time class="ok-ruler-now" datetime=${now} ?data-says=${ruler.says} ${vars({ "--at": `${ruler.now}%` })}><span>${now}</span></time>`}
        <ul>${ruler.events.map(({ row, at, left, lane }) => html`<li ${vars({ "--at": `${at}%`, "--left": `${left}%`, "--lane": lane })}><a href=${row.href} @click=${(event) => { if (!begins && plain(event)) { event.preventDefault(); home.go({ view: "mine", open: row.key }); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } }}>${row.client?.name ? clientMark({ ...row.client, ...lookOf(row.client) }) : nothing}<b>${row.shows.hour}</b><span>${row.shows.name}</span>${notedBy(row, data.person)?.name ? html`<small>${I.noted(I.given(notedBy(row, data.person).name))}</small>` : nothing}</a></li>`)}</ul>
      </div></section>`;
  }
  /** What the company knows of itself has its own place in Clientes, and is none of them. */
  const theirs = () => clients()?.filter(({ name }) => !isCompany(name));
  function their(rows) {
    const all = theirs();
    if (!all?.length) return nothing;
    const first = firstClients(all, rows), refs = refsOf(all), now = today();
    return html`<section class="ok-theirs" aria-labelledby="ok-theirs"><h2 id="ok-theirs">${I.clients}${all.length > first.length ? html`<a href=${PAGES.clients}>${I.allClients(all.length)}</a>` : nothing}</h2><ul>${first.map((one) => {
      const own = rows.filter((row) => row.client?.id === one.id), found = seenOf(one.id, rows) ?? works.get(one.id), picture = found && found !== "none" ? found : null, letter = [...one.name][0]?.toUpperCase(), line = lineOfClient({ rows: own, today: now, works: found });
      return html`<li><a href=${clientPageOf(one.id, PAGES.clients)}><span class="ok-theirs-see" ?data-wide=${picture && picture.width > picture.height * WIDE}>${picture ? shot({ ...picture, alt: "" }) : html`<i aria-hidden="true">${letter}</i>`}</span><b>${clientMark(one)}<span>${one.name}${refs.has(one.id) ? html` <small class="ok-ref">${T.home.which.ref(refs.get(one.id))}</small>` : nothing}</span></b>${line ? html`<small>${line}</small>` : nothing}</a></li>`;
    })}</ul></section>`;
  }
  function recent() {
    const all = home.recent().filter((one) => one.picture).slice(0, FIVE);
    if (!all.length) return nothing;
    const series = all.map((one) => ({ ...one, label: one.app })), now = today(), of = (at) => new Intl.DateTimeFormat("sv-SE", { timeZone: data.time_zone }).format(new Date(at));
    return html`<section class="ok-recent" aria-labelledby="ok-recent"><h2 id="ok-recent">${I.recent(all.map((one) => one.state))}</h2>${wall(all.map((one) => ({ ...one, line: I.was(one.state, shortDay(of(one.at), now)) })), { open: (key) => openPieces(series, key) })}</section>`;
  }
  /** `begins`: in somebody's first days what an application asks to connect is not their work, and the way to the rest is there only when there is more. */
  function programs(begins) {
    const all = [...applications, ...tools];
    if (!all.length) return nothing;
    const lists = home.lists(), waits = (id) => flat(lists, "mine").filter((row) => row.source === "app:" + id && !(begins && asksToRepair(row))).length;
    return html`<section class="ok-programs" aria-labelledby="ok-programs"><h2 id="ok-programs">${I.applications}</h2><ul>${all.slice(0, APPS).map((one) => { const n = waits(one.id), line = n ? I.waiting(n) : !one.out ? briefly(one.about) : isAddress(one.about ?? "") ? I.apart : one.about; return html`<li><a href=${one.href} target=${one.out ? "_blank" : nothing} rel=${one.out ? "noopener" : nothing}><span class="ok-programs-sign">${programIcon(one.icon, one.label)}</span><span><b>${one.label}</b>${line ? html`<small>${line}</small>` : nothing}</span></a></li>`; })}
      ${begins && all.length <= APPS ? nothing : html`<li><a href=${PAGES.all}><span class="ok-programs-sign is-all">${icon("apps")}</span><span><b>${I.all}</b><small>${I.allAbout}</small></span></a></li>`}</ul></section>`;
  }
  return {
    /** `first`: what somebody's first days have in the place of their clients, that lead (first-day-view.js). */
    draw(first = null) { if (!home.state().together) return nothing; return html`${day(Boolean(first))}${first ? nothing : their(everyRow())}${recent()}${first ? first.facts() : nothing}${programs(Boolean(first))}`; },
    /** After the rows are in sight, and only for the clients that are: the latest work of whoever has none here. */
    follow() {
      const all = theirs();
      if (!home.state().together || home.waits() || !all?.length || !blocks.length) return;
      const rows = everyRow();
      for (const { id } of firstClients(all, rows)) if (!works.has(id) && !seenOf(id, rows)) { works.set(id, null); queue.push(id); }
      next();
    },
    /** What was read of each client is asked for again when somebody comes back. */
    again() { works.clear(); queue.length = 0; },
  };
}
