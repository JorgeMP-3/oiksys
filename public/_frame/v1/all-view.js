// Aplicaciones. The pictures, dates, faces, marks, words and links are those of Inicio.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import * as controls from "./work-controls.js";
import { problemText } from "./work-actions.js";
import { face, logo } from "./faces.js";
import { shot } from "./wall.js";
import { vars } from "./set-vars.js";
import { hoursOf, rulerOf } from "./home-around.js";
import { asksToRepair, localDay } from "./home-model.js";
import { dayOf, nameOf } from "./home-words.js";
import { longDay, namedDay, shortDay } from "./work-dates.js";
import { connectHref } from "./plane-link.js";
import T from "./es-work.js";
import I from "./es-home.js";
import H from "./es-handed-in.js";

const t = T.all, month = new Intl.DateTimeFormat("es", { timeZone: "UTC", month: "short" });
// The frame can be rolled back separately from this page.
const { button, doneLine, linkButton, plain, programIcon = controls.icon } = controls;
const mark = (app) => html`<span class="ok-programs-sign">${programIcon(app.icon, app.label)}</span>`;
const date = (row, words) => html`<time datetime=${row.due} title=${longDay(row.due, row.today)}>${words}</time>`;
const title = (app, line = "") => html`<div class="ok-app-name"><a href=${app.href} target=${app.out ? "_blank" : nothing} rel=${app.out ? "noopener" : nothing}>
  ${mark(app)}<b>${app.label}</b></a>${line ? html`<small>${line}</small>` : nothing}</div>`;
const again = (words) => html`<p class="ok-all-note">${words} <a href="">${T.retry}</a></p>`;

/** The marks of a day. Where visits touch, a list in the same order leaves room for every word. */
function appointments(rows, zone) {
  if (!rows.length) return nothing;
  const now = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(new Date());
  const ruler = rulerOf(rows, hoursOf(now), 24);
  const crowded = ruler.lanes > 1 || ruler.events.some(({ row, at }) => at > 84 || nameOf(row).length + (row.client?.name?.length ?? 0) > 60);
  const at = (n) => vars({ "--at": n + "%" });
  return html`<div class="ok-visits" ?data-list=${crowded}>
    ${crowded ? nothing : html`<i aria-hidden="true" ${at(ruler.past)}></i>
      ${ruler.hours.map((hour) => html`<span aria-hidden="true" ${at(hour.at)}>${hour.hour}</span>`)}
      ${ruler.now === null ? nothing : html`<time datetime=${now} ${at(ruler.now)}>${ruler.says ? html`<b>${now}</b>` : nothing}</time>`}`}
    ${ruler.events.map(({ row, at: start }) => html`<a href=${row.href} ${at(start)}>
      ${row.client?.name ? logo(row.client) : nothing}<span><b>${row.shows.hour}</b>${nameOf(row)}<small>${row.client?.name}</small></span></a>`)}
  </div>`;
}

function pieces(rows, open, incomplete, latest, answered, campaign) {
  const first = rows[0], person = first?.shows.person;
  const none = answered ? t.noneLeft : t.noPieces;
  if (!first && latest.length) return html`<h2>${t.latest}</h2><p class="ok-needed">${none}</p>
    <div class="ok-lead-do">${linkButton({ label: t.campaigns, href: campaign.href, variant: "primary" })}</div>`;
  const same = person?.name && rows.every((row) => row.shows.person?.id === person.id && row.due === first.due && row.shows.asks === first.shows.asks);
  return html`<h2>${rows.length ? I.has.piece(rows.length) : incomplete ? I.unsure : none}</h2>
    ${same ? html`<p class="ok-needed">${face(person, "l")}<span>${first.due ? date(first, t.needs(I.given(person.name), rows.length > 1, first.urgency === "late", dayOf(first))) : I.asks(I.given(person.name), first.shows.asks)}</span></p>` : nothing}
    ${first ? html`<div class="ok-lead-do">${button({ label: html`${t.large(rows.length)} <kbd aria-hidden="true">${I.enter}</kbd>`, variant: "primary", keys: "Enter", click: () => open(first.key) })}</div>` : nothing}`;
}
function pictures(rows, open, zone) {
  return html`<div class="ok-previews">${repeat(rows.slice(0, 3), (row) => row.key, (row) => {
    const { picture } = open ? row.shows : row, ratio = picture ? Math.max(.45, Math.min(2.6, picture.width / picture.height)) : 1;
    const day = !open && shortDay(localDay(new Date(row.at), zone), localDay(new Date(), zone));
    return html`<a href=${row.href} ${vars({ "--r": ratio })} @click=${(event) => { if (open && plain(event)) { event.preventDefault(); open(row.key); } }}>
      ${shot(picture, { whole: true })}<span>${row.client?.name ? logo(row.client, "s") : nothing}<span><b>${open ? nameOf(row) : row.name}</b>
        ${open ? nothing : html`<small>${t.approved(row.person?.name && I.given(row.person.name), day)}</small>`}</span></span></a>`;
  })}</div>`;
}
function task(row) {
  const when = row.due && new Date(row.due + "T12:00:00Z"), late = row.urgency === "late";
  return html`<a href=${row.href ?? nothing} class="ok-app-task" target=${row.out ? "_blank" : nothing} rel=${row.out ? "noopener" : nothing}>
    ${when ? html`<span class="ok-date" ?data-late=${late} aria-hidden="true"><i>${month.format(when)}</i><strong>${when.getUTCDate()}</strong></span>` : nothing}
    <span><b>${row.title}</b><small ?data-late=${late}>${when ? date(row, late ? I.expired(dayOf(row)) : I.for(namedDay(row.due, row.today))) : t.noDay}</small>
      ${row.client?.name ? html`<small class="ok-for-client">${logo(row.client, "s")}${row.client.name}</small>` : nothing}</span></a>`;
}
function plan(app, plane, answer, status, whom) {
  const notices = answer?.rows?.filter(asksToRepair) ?? [], link = notices.find((row) => ["aviso.nombrar", "aviso.conectar"].includes(row.id));
  const disconnected = link || answer?.connect !== undefined;
  const rows = answer?.rows?.filter((row) => !asksToRepair(row) && !row.from) ?? [], late = rows.filter((one) => one.urgency === "late");
  const heading = late.length === 1 ? I.has.late(dayOf(late[0])) : late.length ? I.lateTasks(late.length) : I.namedTasks(rows.length);
  const which = disconnected && app.program ? { ...app, label: t.plane } : plane ?? app;
  const can = link ? link.id === "aviso.conectar" : answer?.connect;
  const connect = link ? app.href + "_key/" : can ? connectHref("/auth/plane/connect") : null;
  return html`<section class="ok-plan" id="sin-conectar">
    ${title(which, disconnected ? "" : which.out ? t.apart : t.inside)}
    ${app.responsible ? html`<small>${H.responsible(app.responsible)}</small>` : nothing}
    ${disconnected ? html`<h2>${t.notYet}</h2><p>${can ? t.once : whom(t.nameFirst)}</p>
      ${can ? linkButton({ label: t.connect, href: connect, variant: "primary" }) : connect ? html`<a class="ok-app-more" href=${connect}>${t.who}</a>` : nothing}`
    : html`${status(app)}
      ${notices.map((row) => html`<p><a href=${row.href}>${row.title}</a> ${row.context}</p>`)}
      ${answer?.rows && (rows.length || (!answer.partial && !notices.length)) ? html`<h2>${heading}</h2>` : nothing}
      ${rows.length ? html`<div class="ok-app-tasks">${rows.slice(0, 3).map(task)}</div>` : nothing}`}
    ${!disconnected && app !== plane && plane ? html`<div class="ok-app-links"><a class="ok-app-more" href=${app.href}>${t.allTasks}</a>
      ${app.teamProjects ? html`<a class="ok-app-more" href=${app.teamProjects} target="_blank" rel="noopener">${t.teamTasks}${controls.icon("out")}</a>` : nothing}</div>` : nothing}
  </section>`;
}

export function applicationsView({ data, campaign, answered, calendar, tasks, plane, other, outside, state, load, open, visible, decisions, undo, admin, whom, team }) {
  const status = (app) => {
    const answer = state.get(app);
    if (!answer) return html`<p role="status">${T.loading}</p>`;
    if (answer.absent) return !other.includes(app) && app.about ? html`<p>${app.about}</p>` : nothing;
    if (!answer.down && !answer.partial) return nothing;
    return html`<p class="ok-app-failed" role="status">${answer.down ? T.clients.blockDown(app.label) : t.incomplete}
      <button type="button" @click=${() => load(app)}>${T.retry}</button></p>`;
  };
  const last = decisions.held() ?? decisions.last();
  const notice = last && last.kind !== "undone" ? { done: { title: last.title }, name: last.kind === "refused" ? problemText(last.problem) : last.kind === "done" ? last.past : I.sending,
    undo: decisions.held() ? undo : null, dismiss: decisions.held() ? decisions.flush : decisions.dismiss } : {};
  const waiting = state.get(campaign), rows = waiting?.rows?.filter(visible) ?? [], visits = state.get(calendar);
  const latest = !rows.length && !waiting?.partial ? waiting?.latest ?? [] : [];
  const apart = [...new Set([...(tasks ? [t.plane] : []), ...outside.map((app) => app.label)])];
  return html`<div class="ok-applications ok-all-group" data-ok-all-group ?data-admin=${Boolean(admin)}>
    ${campaign ? html`<section class="ok-campaign">
      <div class="ok-campaign-words">${title(campaign, campaign.responsible && H.responsible(campaign.responsible))}${status(campaign)}
        ${waiting?.rows ? pieces(rows, open, waiting.partial, latest, answered, campaign) : nothing}</div>
      ${rows.length ? pictures(rows, open) : latest.length ? pictures(latest, null, data.time_zone) : nothing}</section>` : nothing}
    ${calendar ? html`<section class="ok-appointments">${title(calendar, calendar.responsible && H.responsible(calendar.responsible))}${status(calendar)}
      ${visits?.rows && (visits.rows.length || !visits.partial) ? html`<h2>${t.visits(visits.rows.length && I.dates(visits.rows.length))}</h2>${appointments(visits.rows, data.time_zone)}` : nothing}</section>` : nothing}
    <div class="ok-app-more-work">
      ${tasks ? plan(tasks, plane, state.get(tasks), status, whom) : nothing}
      ${team.view(mark)}
      ${other.length ? html`<section class="ok-other-apps" aria-label=${t.others}>${other.map((app) => html`<div>
        <a href=${app.href} data-ok-health=${app.health || nothing}>${mark(app)}<span><b>${app.label}</b><small>${app.about.replace(/^([^.]+)\.$/, "$1")}</small>${app.responsible ? html`<small>${H.responsible(app.responsible)}</small>` : nothing}</span></a>
        ${app.home && app.id !== "adverts" ? html`${status(app)}${state.get(app)?.rows?.map((row) => html`<a class="ok-app-item" href=${row.href}>${row.title}</a>`)}` : nothing}
      </div>`)}</section>` : nothing}
      ${outside.length ? html`<section class="ok-app-outside">${outside.map((app) => title(app))}<small>${t.outside(outside.length)}</small></section>` : nothing}
      ${data.partial?.includes("links") ? again(t.linksDown) : nothing}
      ${!data.catalogue.some((group) => group.id !== "pages" && group.items.length) && !data.partial?.length ? html`<h2>${t.nothing}</h2>` : nothing}
      ${admin && apart.length ? html`<p class="ok-app-left">${t.left} ${t.remove(H.list(apart))} <a href=${admin.href + "?ver=aplicaciones"}>${t.responsible}</a></p>` : nothing}
    </div>
  </div>${doneLine(notice)}`;
}
