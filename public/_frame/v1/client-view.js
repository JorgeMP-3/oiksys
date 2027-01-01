// OikSys frame v1 · the page of a client, drawn: who they are and whom to call, what waits for whoever looks, the work, what is left
// to do and what is known. What each thing is, is decided before (client-model.js, clients-state.js, clients-context.js, client-card.js).
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-client.js";
import L from "./es-clients-list.js";
import W from "./es-work.js";
import K from "./es-context.js";
import { ago, clientPage, dayOf, folderOf, leadOf } from "./client-model.js";
import { momentOf } from "./clients-context.js";
import { readersView } from "./client-readers-view.js";
import { agentFace, face, glow, logo } from "./faces.js";
import { addressOf } from "./home-model.js";
import { isCompany } from "./known-topics.js";
import PAGES from "./pages.js";
import { vars } from "./set-vars.js";
import { shot, wall } from "./wall.js";
import { button, icon, linkButton, loading, menu, plain, problemLine } from "./work-controls.js";
import { datedDay, shortDay } from "./work-dates.js";

const t = W.clients;
// How much is seen at once of what is a list: the rest is one press away, and what comes after is in sight.
const FEW = 3, WALL = 24, TASKS = 6, PEOPLE = 3;
const SHOWN = { all: () => true, going: ({ done }) => !done, done: ({ done }) => done };
const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
/** The longest word of a name is what fits in the column, and the name is as large as it lets. */
const wide = (letter) => (/[mw]/i.test(letter) ? 1.08 : /[fijlrtI.,'’-]/.test(letter) ? 0.45 : /[\p{Lu}&]/u.test(letter) ? 0.91 : 0.71);
const longest = (name) => Math.max(...name.normalize("NFD").replace(/\p{M}/gu, "").split(/\s+|(?<=-)/).map((word) => [...word].reduce((sum, letter) => sum + wide(letter), 0)));
const dial = (phone) => "tel:" + phone.replace(/[^+0-9]/g, "");

/**
 * @param {{ clients: object, data: object, blocks: object[], known: object, card: object, people: ReturnType<typeof import("./people.js").createPeople>, manages: boolean,
 *   blockOf: (block: object, one: object) => unknown, period: () => unknown, away: (one: object) => unknown, refOf: (id: string) => unknown, notRead: (said: string, again: () => void) => unknown,
 *   offered: { deciding: (client: string) => boolean, stage: (client: string) => unknown, list: (client: string) => unknown },
 *   names: (ids: string[], more?: string[]) => string, fits: (block: object, one: object) => boolean, acts: (one: object) => object[], draw: () => void,
 *   decided: (key: string) => boolean, asked: (texts: object[], client: string) => Set<string>, open: (series: object[], key: string, find: (key: string) => object | null, back?: object) => unknown }} o  `open`: a piece, large, over the page. `find`: that piece as it waits now.
 *   `decided`: whether this person has just answered about it. `asked`: the questions of a client that are said under a note of it
 */
export function clientView({ clients, starting, lastSaid, data, blocks, known, readerAdmin, questionsForReaders, office, companyLogo, offered, card, people, decided, asked, blockOf, period, away, refOf, notRead, names, asking, fits, acts, draw, open }) {
  const ui = { shows: "all", all: new Set() }, moment = (iso) => momentOf(iso, Date.now(), data.time_zone), today = () => dayOf(new Date(), data.time_zone);
  const app = (id) => data.catalogue?.flatMap((group) => group.items).find((item) => item.id === id);
  // The catalogue is for the person, the answer for this client. An empty answer and a refusal both omit the block.
  const here = (id) => {
    const answer = clients.answer("app:" + id);
    if (answer?.refused || !["ready", "omit"].includes(answer?.kind)) return null;
    if (id === "plane-tasks" && clients.state().work["app:plane-tasks"]?.kind === "absent") return null;
    return app(id);
  };
  const more = (id) => { ui.all.add(id); draw(); };
  const some = (id, list, most) => (ui.all.has(id) || list.length <= most + 1 ? list : list.slice(0, most));
  const rest = (id, list, most, words) => (some(id, list, most).length === list.length ? nothing : html`<button class="ok-cl-rest" type="button" @click=${() => more(id)}>${words(list.length - most)}</button>`);
  const inHome = (one) => one.href ?? one.row.href ?? PAGES.home + addressOf("", { view: one.place, open: one.key });

  // ── Who they are ──
  function person(one, first, writes) {
    const edit = writes ? html`<span class="ok-cl-edit">${button({ label: T.acts.edit(one.name), icon: "edit", only: true, variant: "quiet", click: () => card.open(clients.client().id, "contact", one.id) })}</span>` : nothing;
    return html`<li class="ok-cl-person ${first ? "is-first" : ""}" id="ok-c-${one.id}" tabindex="-1">${face(one, "l")}
      <span class="ok-cl-about"><b>${one.name}</b>${one.role ? html`<small>${one.role}</small>` : nothing}</span>${edit}
      ${one.phone ? html`<a class="ok-cl-phone" href=${dial(one.phone)} aria-label=${T.call(one.name)}>${one.phone}</a>` : nothing}
      ${!one.email ? nothing : first ? html`<a class="ok-btn ok-cl-mail" href="mailto:${one.email}" aria-label=${T.mail(one.name)}>${icon("mail")}${T.write}</a>` : html`<a class="ok-cl-email" href="mailto:${one.email}" title=${one.email} aria-label=${T.mail(one.name)}>${one.phone ? T.write : one.email}</a>`}</li>`;
  }
  /** «La movió Luis, ayer a las 17:20». Of whoever the portal may not name, nothing. */
  const didLine = ({ last }) => (last?.person.name ? html`<small>${last.did} ${last.person.name}, ${moment(last.at)}</small>` : nothing);
  function who(one, page, deciding, start) {
    const answer = clients.answer("card"), ready = answer?.kind === "ready" ? answer : null, writes = Boolean(ready?.writes), own = ready?.card, contacts = ready ? card.contacts(one.id) : [];
    const looks = own ? { name: one.name, logo: own.logo, colour: own.colour } : one, few = some("people", contacts, PEOPLE), line = own?.line;
    const company = isCompany(one.name), moreLabel = company ? T.office.more : T.acts.more;
    const mark = company && !looks.logo && companyLogo ? { name: one.name, logo: { src: companyLogo, width: 84, height: 84, on: "any" } } : looks;
    const said = clients.answer("context"), folder = !company && said?.kind === "ready" && folderOf(said.texts);
    const contactsOf = () => html`<ul class="ok-cl-people">${repeat(few, ({ id }) => id, (each, n) => person(each, !n, writes))}</ul>${rest("people", contacts, PEOPLE, T.lead.rest)}`;
    const doing = [...(writes ? [{ id: "card", label: T.acts.card, run: () => card.open(one.id, "card") }, ...company ? [] : [{ id: "contact", label: T.acts.contact, run: () => card.open(one.id, "contact") }]] : []), ...acts(one)];
    return html`<aside class="ok-cl-who" aria-label=${company ? one.name : T.who}>
      <div class="ok-cl-top">${start ? starting.mark(start, mark) : logo(mark, "l")}
        ${folder ? html`<a class="ok-cl-folder" href=${folder} title=${folder} target="_blank" rel="noopener noreferrer">
          <svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5h6.5l2 2.5H21v11H3z"/></svg><u>${T.folder}</u></a>` : nothing}
        ${menu({ title: moreLabel, items: doing, trigger: { label: moreLabel, icon: "dots", only: true, variant: "quiet" } })}</div>
      <h2 class="ok-cl-name" id="ok-client-title" tabindex="-1" ${vars({ "--n": longest(one.name).toFixed(2) })}>${one.name}${refOf(one.id, true)}</h2>
      ${line || company ? html`<p class="ok-cl-line">${line || T.office.line}</p>` : nothing}
      ${answer?.kind === "down" ? problemLine(company ? T.office.down : T.down, html`<button type="button" @click=${() => clients.retry("card")}>${W.retry}</button>`) : nothing}
      ${deciding ? offered.list(one.id) : start ? html`${starting.contact(start, contacts.length ? contactsOf() : null)}${lastSaid?.(one, true)}` : html`${company ? (offered.wholeTeam(one.id) && clients.answer("context")?.kind === "ready" ? html`<p class="ok-office-team">${T.office.team}</p>` : nothing) : contacts.length ? contactsOf()
        : ready ? html`<div class="ok-cl-none"><p>${T.empty.contacts}</p>${writes ? button({ label: T.empty.contact, click: () => card.open(one.id, "contact") }) : nothing}</div>` : nothing}
      ${lastSaid?.(one, true)}
      ${readersView({ clients, data, people, asking: readerAdmin, questionsForReaders, one, blocks: ownOf(one), wholeTeam: company && offered.wholeTeam(one.id) })}
      ${page.next.length || page.off.length || page.last.length ? html`<ul class="ok-cl-next" aria-label=${T.next.name}>${page.next.slice(0, FEW).map((next) => html`<li><a href=${next.href}><b ?data-late=${next.late}>${company && /^\p{L}{3}$/u.test(next.when) ? `${next.when} ${Number(next.due.slice(-2))}` : next.when}</b><span>${next.said}${didLine(next)}</span></a></li>`)}
        ${page.off.map((off) => html`<li class="is-off"><a href=${off.href}><b><s>${off.when}</s></b><span><s>${off.said}</s>${off.last.person.name ? didLine(off) : html`<small>${off.state}</small>`}</span></a></li>`)}
        ${page.last.slice(0, 1).map((last) => html`<li class="is-last"><a href=${last.href}><span>${last.state}</span><span>${last.said}</span></a></li>`)}</ul>` : nothing}`}
    </aside>`;
  }

  // ── What waits, the work and what is left to do ──
  /** What waits for whoever looks, as Inicio has it: with the answers that its application takes. */
  const rowOf = (id, key) => clients.rowsOf(id).find((one) => one.key === key && one.place === "mine")?.row ?? null;
  /** The pieces that can be seen large, one after the other: what leads, and the wall. */
  const seriesOf = (one, page) => [...(page.lead?.row.shows?.picture ? [page.lead.row] : []), ...page.pieces.filter(({ picture }) => picture).map((piece) => rowOf(one.id, piece.key) ?? { ...piece, client: { id: one.id, name: one.name }, label: piece.app })];
  async function see(one, page, key, back) {
    const there = (which) => { const now = clients.client(); return now?.id === one.id && (Boolean(rowOf(one.id, which)) || nowOf(now).pieces.some((piece) => piece.key === which)); };
    await open(seriesOf(one, page), key, { find: (which) => rowOf(one.id, which), there, back });
    // What had the focus may have gone with what was decided.
    if (document.activeElement === document.body) document.getElementById("ok-client-title")?.focus({ preventScroll: true });
  }
  const large = (one, page, key) => (event) => { if (plain(event)) { event.preventDefault(); see(one, page, key); } };
  function waiting(one, page) {
    const { lead } = page;
    if (!lead) return nothing;
    const { title, picture, person: by, since, asks } = leadOf(lead, today()), { row } = lead, href = inHome(lead), agent = row.proposal?.program;
    return html`<section class="ok-cl-lead ${picture ? "" : "is-words"}" aria-labelledby="ok-lead">
      ${picture ? html`<a class="ok-cl-sheet" href=${href} tabindex="-1" aria-hidden="true" ${vars({ "--r": (picture.width / picture.height).toFixed(4) })} @click=${large(one, page, lead.key)}>${shot(picture, { whole: true })}</a>` : nothing}
      <div class="ok-cl-say"><h3 id="ok-lead" ?data-late=${lead.late}>${title}</h3>
        ${asks || since ? html`<p class="ok-cl-ask">${agent ? agentFace(people.of(data.person), "l") : by ? face(by, "l") : nothing}<span>${asks}${since ? html`<small>${ago(since, moment)}</small>` : nothing}</span></p>` : nothing}
        <p class="ok-cl-press">${picture ? button({ label: T.lead.large, variant: "primary", click: () => see(one, page, lead.key) })
          : linkButton({ label: row.source === "requests" ? T.lead.answer : row.shows ? T.lead.open(row.label) : T.lead.see, href, variant: "primary", out: row.out })}</p>
      </div></section>`;
  }
  const line = (one) => html`<li data-key=${one.key} ?data-beside=${one.beside}><a href=${inHome(one)}>${one.row.shows?.picture ? shot(one.row.shows.picture) : nothing}<b>${one.title}</b><small>${one.late ? html`<span data-late>${W.home.lateMark}</span>` : one.urgent ? html`<span data-warn>${W.home.urgent}</span>` : nothing}<span>${one.label}</span>${one.due ? html`<span ?data-late=${one.late}>${shortDay(one.due, one.today)}</span>` : nothing}</small></a></li>`;
  const lines = (id, name, list) => (!list.length ? nothing : html`<section class="ok-cl-part" aria-labelledby="ok-p-${id}"><h3 class="ok-cl-h" id="ok-p-${id}">${name}</h3><ul class="ok-cl-lines is-own">${repeat(some(id, list, FEW), ({ key }) => key, line)}</ul>${rest(id, list, FEW, T.lead.rest)}</section>`);
  function work(one, page) {
    const { pieces, lead } = page, campaigns = clients.answer("app:campaigns")?.empty && app("campaigns"), both = pieces.some(SHOWN.going) && pieces.some(SHOWN.done), shows = both ? ui.shows : "all", now = pieces.filter(SHOWN[shows]);
    if (!pieces.length) return lead || !campaigns ? nothing : html`<section class="ok-cl-part" aria-labelledby="ok-p-work"><h3 class="ok-cl-h" id="ok-p-work">${T.work.name}</h3><div class="ok-cl-none"><p>${T.work.empty}</p>${linkButton({ label: T.work.first(campaigns.label), href: campaigns.href })}</div></section>`;
    return html`<section class="ok-cl-part is-work" aria-labelledby="ok-p-work"><header class="ok-cl-head"><h3 class="ok-cl-h" id="ok-p-work">${T.work.name}</h3>
        ${both ? html`<div class="ok-cl-filter" role="group" aria-label=${T.work.show}>${Object.keys(SHOWN).map((id) => html`<button type="button" aria-pressed=${String(id === shows)} @click=${() => { ui.shows = id; draw(); }}>${T.work[id]}</button>`)}</div>` : nothing}</header>
      ${wall(some("work", now, WALL), { large: !lead, open: (key) => { const piece = pieces.find((each) => each.key === key); if (piece.picture) see(one, page, key); else location.assign(piece.href); } })}
      ${rest("work", now, WALL, T.work.rest)}
      ${page.more.map((one) => html`<a class="ok-cl-rest" href=${one.href}>${T.work.more(one.n, one.app)}</a>`)}</section>`;
  }
  const task = (one) => html`<li data-key=${one.key}><a href=${one.row.href ?? inHome(one)} target=${one.row.out ? "_blank" : nothing} rel=${one.row.out ? "noopener" : nothing}><time datetime=${one.due ?? nothing} ?data-late=${one.late}>${one.due ? datedDay(one.due) : T.tasks.noDay}</time><span>${one.title}</span></a></li>`;
  /** The ones of whoever looks, and the way to the ones of everybody, which OikSys does not have. `alone`: nothing else is on the page, and the way to Tareas is not left out. */
  function tasks(one, { tasks: list }, alone) {
    const own = here("plane-tasks"), root = (one.plane || own || list.length) && data.plane && data.workspace && `${data.plane}/${encodeURIComponent(data.workspace)}/`;
    const all = root ? html`<a href=${root + (one.plane ? `projects/${encodeURIComponent(one.plane)}/issues/` : "")} target="_blank" rel="noopener">${T.tasks.all}</a>` : own ? html`<a href=${own.href}>${T.tasks.open(own.label)}</a>` : nothing;
    if (!list.length) return html`${away(one)}${root || (own && alone) ? html`<p class="ok-cl-part ok-cl-only">${all}</p>` : nothing}`;
    return html`<section class="ok-cl-part" aria-labelledby="ok-p-tasks"><header class="ok-cl-head"><h3 class="ok-cl-h" id="ok-p-tasks">${T.tasks.name}</h3>${all}</header>
      <ul class="ok-cl-tasks is-own">${repeat(some("tasks", list, TASKS), ({ key }) => key, task)}</ul>${rest("tasks", list, TASKS, T.lead.rest)}${away(one)}</section>`;
  }
  const kindOf = ({ id }) => clients.answer(id)?.kind ?? "loading";
  /** At the foot of the window, over everything: in the page itself, it would move what waits when it goes. */
  const reading = (own) => (clients.workLacks().length || !(clients.workReading() || own.some((block) => kindOf(block) === "loading")) ? nothing : html`<p class="ok-own-note is-late" data-foot role="status"><span>${t.reading}</span></p>`);
  /** What could not be read: once, and with one button for all of it. */
  function lacking(one, own) {
    const down = own.filter((block) => block.id !== "card" && kindOf(block) === "down"), lacks = clients.workLacks(), unseen = clients.workUnseen(one.id), said = names(lacks, down.map(({ label }) => label));
    if (said) return html`<p class="ok-now is-lacking" role="alert"><span>${t.lacks(said)}</span><button type="button" @click=${() => { clients.readWork(); for (const { id } of down) clients.retry(id); }}>${W.retry}</button></p>`;
    // Asking again would bring the same: the application says why, and who can solve it.
    return unseen.length ? html`<p class="ok-now is-lacking"><span>${t.lacks(names(unseen))}</span><a href=${app(unseen[0].slice(4))?.href}>${W.actions.open}</a></p>` : nothing;
  }

  const ownOf = (one) => blocks.filter((block) => fits(block, one));
  /** What there is now. A piece that has just been decided is still in the work, and says that it is on its way. */
  function nowOf(one) {
    const now = clientPage({ rows: clients.rowsOf(one.id).filter(({ key }) => !decided(key)), today: today(), timeZone: data.time_zone, blocks: ownOf(one).filter(({ id }) => id.startsWith("app:")).map((block) => ({ ...block, answer: clients.answer(block.id) })) });
    // A question whose answer comes from a note is said under it too: where that column is in sight, only there (client.css).
    const said = asked(clients.answer("context")?.texts ?? [], one.id), others = now.others.map((other) => ({ ...other, beside: other.row.source === "requests" && said.has(other.row.id) }));
    return { ...now, others: [...others.filter(({ beside }) => !beside), ...others.filter(({ beside }) => beside)], pieces: now.pieces.map((piece) => (decided(piece.key) ? { ...piece, line: T.decided.sending } : piece)) };
  }
  function officePage(one, own, now, said, whole) {
    const ready = whole && said?.kind === "ready", { lead, rest } = ready ? office(one.id) : {};
    // The person's unsent questions stay among the lines that open in Inicio. Actual questions and conversations open here.
    const other = [now.lead, ...now.others].filter(item => item && !item.row.shows?.picture && (item.row.source !== "requests" || item.row.prepared));
    const extra = html`${rest?.length ? html`<div class="ok-known-do">${rest}</div>` : nothing}
      ${lines("others", T.lead.others, other)}${lines("arrived", T.lead.arrived, now.arrived)}
      ${now.tasks.length ? tasks(one, now, false) : nothing}`;
    return html`<article class="ok-cl ok-office" aria-labelledby="ok-client-title" ?data-question=${lead} ?data-empty=${ready && !said.texts.length}>
      ${who(one, now, false)}
      ${lead ?? nothing}
      <section class="ok-cl-known" data-block="context" aria-labelledby="ok-b-context">
        ${clients.state().list.old ? notRead(t.old, () => clients.fresh()) : nothing}
        ${whole ? lacking(one, own.filter(block => block.id !== "context")) : nothing}
        ${!whole || said?.kind === "loading" ? loading() : ready || said?.kind === "denied" ? known.column(said, one.id, extra)
          : html`<div class="ok-cl-scroll"><h3 class="ok-cl-h" id="ok-b-context">${K.name}</h3>
            ${said?.kind === "down" ? problemLine(T.office.down, html`<button type="button" @click=${() => clients.retry("context")}>${W.retry}</button>`) : quiet(asking(K.denied.other))}</div>`}
      </section>${reading(own)}
    </article>`;
  }
  /** @param {boolean} whole  whether what there is can be seen already: until then each part keeps its place */
  function page(one, whole) {
    const own = ownOf(one), context = own.find(({ id }) => id === "context"), said = context && clients.answer("context");
    const now = nowOf(one);
    // What an application says only in words, and the figures of some days.
    const others = own.filter(({ id }) => { const answer = clients.answer(id); return !["context", "reads", "card", "app:plane-tasks"].includes(id) && !["omit", "link"].includes(answer?.kind) && !answer?.work && answer; }), dated = others.filter(({ id }) => ["ads", "attention", "crm"].includes(id));
    const sees = context && !["omit", "link"].includes(said?.kind), unclear = clients.workUnclear(one), tell = clients.workMore(), deciding = Boolean(context) && offered.deciding(one.id);
    if (isCompany(one.name) && !deciding) { starting.seen(null); return officePage(one, own, now, said, whole); }
    // A figures block (including the example agency's sample spend) comes even with a newly registered client.
    const cardNow = clients.answer("card"), figures = others.filter(({ id }) => id === "app:adverts" || dated.some(block => block.id === id));
    const writable = whole && !isCompany(one.name) && !clients.state().list.old && cardNow?.kind === "ready" && cardNow.writes && said?.kind === "ready" && said.writes;
    const messages = lastSaid?.(one) ?? nothing;
    const idle = messages === nothing && others.length === figures.length &&
      ![now.others, now.arrived, now.pieces, now.tasks, now.next, now.last, now.off].some(rows => rows.length);
    // Keep an open editor through saves. On returning, the sixth note or the first work ends the first steps.
    const empty = writable && !clients.workReading() && said.texts.length < 6 && !said.deleted.length &&
      idle && (!now.lead || now.lead.row.source === "proposed");
    const start = starting.seen(writable && (starting.here(one.id) || empty) ? one : null);
    // Keep the title and its open menu mounted when the last read reveals the first steps.
    const first = !deciding && start;
    const article = body => html`<article class=${first ? "ok-cl ok-first" : "ok-cl"} aria-labelledby="ok-client-title" ?data-lead=${whole && now.lead && !deciding && !first} ?data-known=${sees}>
      ${who(one, now, deciding, first)}${body}
    </article>`;
    if (first) return article(html`
      <div class="ok-cl-main">${messages}
        ${starting.main(start, said, here, lacking(one, own), figures.length ? html`<div class="ok-blocks">${dated.length ? period() : nothing}${repeat(figures, ({ id }) => id, block => blockOf(block, one))}</div>` : nothing)}
        ${away(one)}
        ${unclear || tell ? html`<p class="ok-quiet">${unclear ? t.workUnclear : t.workMoreOf} <a href=${PAGES.home}>${t.workWhere}</a></p>` : nothing}
      </div>${reading(own)}
      <aside class="ok-cl-known" data-block="context" aria-labelledby="ok-b-context">${starting.notes(start, said)}</aside>
    `);
    // A task or a visit is evidence in its own right. Only after every read has settled can the card be all there is.
    const missing = away(one) !== nothing || clients.workLacks().length || clients.workUnseen(one.id).length;
    const parts = own.filter(({ id }) => !["card", "reads", "app:plane-tasks"].includes(id));
    const settled = idle && !now.lead && !missing && !unclear && !tell && !clients.state().list.old &&
      !clients.workReading() && !own.some(block => ["loading", "down", "big"].includes(kindOf(block)));
    const alone = settled && parts.every(({ id }) => clients.answer(id)?.refused);
    const only = alone && !one.plane && !here("plane-tasks"), clear = settled && !alone;
    return article(html`
      <div class="ok-cl-main">${deciding ? offered.stage(one.id) : html`
        ${clients.state().list.old ? notRead(t.old, () => clients.fresh()) : nothing}
        ${!whole ? html`<div class="ok-cl-do">${loading()}</div>` : html`${waiting(one, now)}
        <div class="ok-cl-do">${lacking(one, own)}
          ${lines("others", now.lead ? T.lead.others : T.lead.waits, now.others)}
          ${messages}
          ${only ? quiet(asking(T.only)) : html`
          ${clear ? html`<div class="ok-cl-part ok-cl-say"><h3>${L.noWork}</h3></div>` : nothing}
          ${work(one, now)}
          ${tasks(one, now, alone)}`}
          ${lines("arrived", T.lead.arrived, now.arrived)}
          ${unclear || tell ? html`<p class="ok-quiet">${unclear ? t.workUnclear : t.workMoreOf} <a href=${PAGES.home}>${t.workWhere}</a></p>` : nothing}
          ${dated.length ? html`<div class="ok-blocks">${period()}${repeat(dated, ({ id }) => id, (block) => blockOf(block, one))}</div>` : nothing}
          ${others.length > dated.length ? html`<div class="ok-blocks">${repeat(others.filter((block) => !dated.includes(block)), ({ id }) => id, (block) => blockOf(block, one))}</div>` : nothing}
          ${!only && one.directoryOnly && blocks.some(({ id }) => ["ads", "crm"].includes(id)) ? quiet(t.directoryOnly) : nothing}
        </div>`}`}
      </div>${reading(own)}
      ${!sees ? nothing : html`<aside class="ok-cl-known" data-block="context" aria-labelledby="ok-b-context" aria-busy=${!whole || !said || said.kind === "loading" ? "true" : nothing}>${!whole || !said || said.kind === "loading" ? html`<div class="ok-cl-scroll"><h3 class="ok-cl-h" id="ok-b-context" tabindex="-1">${K.name}</h3>${loading()}</div>`
        : said.kind === "down" ? html`<div class="ok-cl-scroll"><h3 class="ok-cl-h" id="ok-b-context" tabindex="-1">${K.name}</h3>${problemLine(isCompany(one.name) ? T.office.down : K.down, html`<button type="button" @click=${() => clients.retry("context")}>${W.retry}</button>`)}</div>`
        : known.column(said, one.id)}</aside>`}
    `);
  }

  // ── Whoever comes to call somebody ──
  let followed = null;
  /** The person of the address, in sight and marked once. One that is not there says nothing. */
  function follow() {
    const link = new URLSearchParams(location.search), id = link.get("contacto"), place = id && document.getElementById("ok-c-" + id), key = `${link.get("cliente")} ${id}`;
    if (id && !place && clients.answer("card")?.contacts?.some((one) => one.id === id) && !ui.all.has("people")) return more("people");
    if (!place || followed === key) return;
    followed = key;
    place.focus({ preventScroll: true });
    place.scrollIntoView({ block: "center" });
    glow(place);
  }
  /** A piece in large once more, with the words that were taken back. */
  const again = (one, { key, ...back }) => see(one, nowOf(one), key, back);
  return { page, follow, again, opened: () => { ui.shows = "all"; ui.all.clear(); } };
}
