import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { button, doneLine } from "./work-controls.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { LIST, thingOf, valueOf } from "./admin-model.js";
import D from "./es-departures.js";
import T from "./es-work.js";

const path = "/api/admin/departures";
const label = one => one.name || (one.id === "vault" ? D.account : D.mail);
const pending = one => one.kind !== "integrated" && !one.finished;
const open = (app, title = label(app)) => html`<a href=${app.manage} target="_blank" rel="noopener noreferrer">${title} ↗</a>`;

// The list and the checks are independent of taking access away. Of what it looks at by itself, the portal says which lines are due (`due`).
// Coming back from the page of Plane where somebody is taken out looks at that line again, whenever it was.
export function departurePanel({ admin, read, send, redraw, leads, leaving }) {
  let data, previous, editing, problem, why, writing = false, reading = 0;
  let selection = "", preview = [], checkingForm = false;
  const checking = new Set(), visited = new Set(), asked = new Map();
  // «Ya está fuera» can be taken back for the same six seconds as a decision in Inicio: only then it is sent.
  const marks = createDecisions({ run: async ({ job }) => {
    const result = await send(path, job).catch(() => null);
    if (result?.status !== 200) problem = result?.status === 409 ? D.change : D.failed;
    await load();
    return { ok: result?.status === 200 };
  } });
  marks.subscribe(redraw);
  sentOnLeaving(marks, { out: leaving });
  async function load(look = false) {
    const round = ++reading, answer = await read(path).catch(() => null);
    if (round !== reading) return;
    data = answer?.schema_version === "oiksys.departures.v1" ? answer : null;
    if (data) data.projects ??= [];
    const exit = data?.departures.find(one => one.programs.some(pending)), who = exit && admin.one(exit.user_id)?.name;
    for (const note of document.querySelectorAll("[data-ok-departure-update]")) note.textContent = who ? T.frame.departure(who, exit.programs.filter(pending).length) : "";
    redraw();
    if (!look || !data) return;
    const jobs = data.departures.flatMap(exit => exit.programs.filter(one => pending(one) && one.kind === "connected").map(one => ({ key: exit.event, due: one.due, job: { action: "check", event: exit.event, program: one.id } })));
    jobs.push(...data.projects.filter(row => row.manage).map(row => ({ key: row.id, due: row.due, job: { action: "project", id: row.id } })));
    for (const { key: line, due, job } of jobs) {
      if (round !== reading) break;
      const back = visited.delete(line);
      if ((back || due) && !await check(back ? job : { ...job, auto: true }, false)) break;
    }
    if (round === reading && jobs.length) await load();
  }
  /** Whether there is any use in looking at the next one: not when their minute in Plane is for their own work. */
  async function check(job, refresh = true) {
    const line = job.event ?? job.id;
    if (checking.has(line)) return true;
    checking.add(line);
    redraw();
    const result = await send(path, job).catch(() => null);
    checking.delete(line);
    if (![200, 409].includes(result?.status)) problem = D.failed;
    if (result?.body?.saved) why = result.body.why;
    if (refresh) await load();
    return result?.body?.saved !== false;
  }
  // An answer to a previous selection never enters the next question.
  async function before({ form, clients, permits, projects }) {
    const change = form?.action === "permit" && form.thing === LIST && form.target.kind === "person" && !form.give;
    let removed = [];
    if (change && projects?.size) {
      const { role, value } = valueOf(permits, form.target, thingOf(permits, LIST), "leer");
      const next = form.changes ? form.changes[0].clients ?? role : form.scope === "none" ? [] : form.scope === "some" ? form.clients : "*";
      removed = clients.filter(({ id }) => projects.has(id) && (value === "*" || value.includes(id)) && next !== "*" && !next.includes(id));
    }
    const key = removed.length ? JSON.stringify([form.target.id, permits.version, removed]) : "";
    if (key === selection) return;
    selection = key;
    preview = [];
    checkingForm = !!key;
    for (const { id, name } of removed) {
      const result = await send(path, { action: "preview", client: id, person: form.target.id, auto: true }).catch(() => null);
      if (selection !== key) return;
      if (result?.status === 200 && result.body?.member === true) preview.push({ name, manage: result.body.manage });
      else if (result?.status === 200 && result.body?.member === null) preview.push({ name, who: result.body.who });
      else if (result?.status !== 409 && result?.status !== 200) preview.push({});
      redraw();
    }
    checkingForm = false;
    redraw();
  }
  function warningBefore() {
    if (!preview.length && !checkingForm) return nothing;
    return html`<div class="adm-preview">${preview.map(row => html`<p class="ok-fill-note" role="status">${row.manage ? html`${D.before(row.name)} ${manage(row)}` : row.who ? D.notYours(row.name, row.who) : row.name ? D.unknown(row.name) : D.failed}</p>`)}
      ${checkingForm ? html`<p class="ok-fill-note" role="status">${D.reading}</p>` : nothing}</div>`;
  }
  const manage = row => html`<a href=${row.manage} target="_blank" rel="noopener noreferrer" @click=${() => row.id && visited.add(row.id)}>${D.manageProject} ↗</a>`;
  function update() {
    const state = admin.state();
    if (state.kind !== "ready") { data = previous = undefined; reading++; return; }
    before(state);
    const key = state.permits.version + ":" + state.people.filter(one => one.status === "out").map(one => one.id).join(",");
    if (key !== previous) { previous = key; load(true); }
  }
  addEventListener("focus", () => { if (admin.state().view === "people" && data && !writing && !checking.size) load(true); });
  async function write(body) {
    if (writing) return;
    problem = null;
    writing = true;
    redraw();
    const result = await send(path, body).catch(() => null);
    writing = false;
    if (result?.status === 200) editing = null;
    else problem = result?.status === 409 ? D.change : result?.status === 400 ? D.invalid : D.failed;
    await load();
  }
  const warning = () => html`<p class="ok-problem" role="alert">${problem || D.unavailable}
    <button type="button" @click=${() => { problem = null; load(true); }}>${D.retry}</button></p>`;
  const edit = app => { editing = app && { ...app, version: data.version }; problem = null; redraw(); };
  function form() {
    const app = editing, custom = !app.id || app.custom;
    const field = (name, title, value = "", url = false) => html`<label>${title}<input type=${url ? "url" : "text"}
      name=${name} required maxlength=${url ? 512 : 60} .value=${value} @input=${event => { app[name] = event.target.value; }} autocomplete="off"></label>`;
    const save = event => {
      event.preventDefault();
      const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, text]) => [key, text.trim()]));
      write({ ...values, action: "save", id: app.id, version: app.version });
    };
    return keyed(app, html`<form class="adm-program" @submit=${save}>
      ${custom ? html`${field("name", D.name, app.name)}${field("url", D.url, app.url, true)}` : html`<b>${label(app)}</b>`}
      ${app.kind === "connected" ? nothing : field("manage", D.manage, app.manage, true)}
      ${field("responsible", D.responsible, app.responsible)}
      <div>${button({ label: D.save, type: "submit", variant: "primary", disabled: writing })}
        ${button({ label: D.cancel, click: () => edit(null), disabled: writing })}
        ${app.custom ? button({ label: D.remove, click: () => write({ action: "remove", id: app.id, version: app.version }), disabled: writing }) : nothing}</div></form>`);
  }
  function kind(id) {
    const app = data?.programs.find(one => one.id === id || one.application?.id === id);
    return app ? html`<small>${T.all.kinds[app.kind]}</small>` : nothing;
  }
  /** The programs and who answers for each one, for the tab that keeps them. */
  function list() {
    if (data === undefined) return nothing;
    if (!data) return warning();
    return html`<div class="adm-exits">
      <details class="ok-more-of" open><summary>${D.applications}</summary><p>${D.detail}</p>
        <ul class="ok-todos">${data.programs.map(app => html`<li><span>
          <b>${app.manage ? open(app, app.application ? app.application.name + " · " + label(app) : label(app)) : label(app)}</b>
          <small>${T.all.kinds[app.kind]} · ${T.all.access[app.kind]}</small>
          ${app.manage ? html`<small>${D.remover(app.responsible || D.admin)} · ${new URL(app.manage).host}</small>` : nothing}</span>
          ${app.manage ? button({ label: D.edit, click: () => edit(app), disabled: writing }) : nothing}</li>`)}</ul>
        ${editing ? form() : button({ label: D.add, click: () => edit({}) })}
        ${problem ? warning() : nothing}
      </details></div>`;
  }
  /** Which programs only this person's permissions name (`personalKey`): it is asked before anybody presses, once for what there is now. */
  function leavingOf(one) {
    const key = one.id + " " + admin.state().permits.version;
    if (!asked.has(key)) {
      asked.set(key, undefined);
      read(path + "?leaving=" + encodeURIComponent(one.id)).catch(() => null).then(body => { asked.set(key, Array.isArray(body?.leaving) ? body.leaving : null); redraw(); });
    }
    return asked.get(key);
  }
  const exitOf = one => (one.status === "out" && data?.departures.find(row => row.user_id === one.id)) || null;
  const ofPerson = (rows, one) => (one.status === "out" ? [] : rows?.filter(row => row.person === one.id) ?? []);
  const people = {
    data: () => data, label, pending, exitOf, leavingOf,
    /** The programs that nobody has said this person is out of. */
    left: one => exitOf(one)?.programs.filter(pending) ?? [],
    /** The clients taken away from this person whose project in Plane may go on open, and those that somebody closed by hand. */
    projects: one => ofPerson(data?.projects, one), closed: one => ofPerson(data?.confirmedProjects, one),
    preview: () => ({ rows: preview, reading: checkingForm }),
    /** Whether somebody is looking at this line now, or is about to write it. */
    busy: line => checking.has(line), writing: () => writing, held: key => ["held", "sending"].includes(marks.of(key)?.kind),
    look: job => check(job), visit: line => visited.add(line), hold: marks.hold,
    /** Why nobody could look, when it is the key of whoever looks and not the other person: the page where it is put. */
    ownKey: () => (why === "no_key" && data?.programs.find(app => app.application?.key)?.application.key) || "",
    problem: () => (problem || data === null ? warning() : nothing),
  };
  /** What was just marked, while it can be taken back or is on its way. */
  function marking() {
    const held = marks.held(), last = held ?? marks.last();
    return held || last?.kind === "sending" ? doneLine({ done: { title: last.title }, name: D.marking, undo: held ? marks.undo : undefined, dismiss: marks.flush }) : null;
  }
  // «Aplicaciones» draws the programs from the same reading, and asks for it again after it saves.
  return { update, list, people, warningBefore, kind, marking, current: () => data, reload: load };
}
