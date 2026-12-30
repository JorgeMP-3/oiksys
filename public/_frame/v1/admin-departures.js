import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { button } from "./work-controls.js";
import { LIST, thingOf, valueOf } from "./admin-model.js";
import { longMoment } from "./work-dates.js";
import D from "./es-departures.js";
import T from "./es-work.js";
import A from "./es-admin.js";

const path = "/api/admin/departures";
const label = one => one.name || (one.id === "vault" ? D.account : D.mail);
const pending = one => one.kind !== "integrated" && !one.finished;
const open = (app, title = label(app)) => html`<a href=${app.manage} target="_blank" rel="noopener noreferrer">${title} ↗</a>`;

// The list and the checks are independent of taking access away. A return from an outside program checks Plane again.
export function departurePanel({ admin, read, send, redraw, leads }) {
  let data, previous, editing, problem, writing = false, reading = 0;
  let selection = "", preview = [], checkingForm = false;
  const checking = new Set();
  async function load(look = false) {
    const round = ++reading, answer = await read(path).catch(() => null);
    if (round !== reading) return;
    data = answer?.schema_version === "oiksys.departures.v1" ? answer : null;
    if (data) data.projects ??= [];
    redraw();
    if (!look || !data) return;
    const jobs = data.departures.filter(exit => exit.programs.some(one => pending(one) && one.kind === "connected"))
      .map(exit => ({ action: "check", event: exit.event, program: "plane" }));
    jobs.push(...data.projects.filter(row => row.manage).map(row => ({ action: "project", id: row.id })));
    for (const job of jobs) {
      if (round !== reading) break;
      await check(job, false);
    }
    if (round === reading && jobs.length) await load();
  }
  async function check(job, refresh = true) {
    const key = job.event ?? job.id;
    if (checking.has(key)) return;
    checking.add(key);
    redraw();
    const result = await send(path, job).catch(() => null);
    checking.delete(key);
    if (![200, 409].includes(result?.status)) problem = D.failed;
    if (refresh) await load();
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
      const result = await send(path, { action: "preview", client: id, person: form.target.id }).catch(() => null);
      if (selection !== key) return;
      if (result?.status === 200 && result.body?.member === true) preview.push({ name, manage: result.body.manage });
      else if (result?.status === 200 && result.body?.member === null) preview.push({ name });
      else if (result?.status !== 409 && result?.status !== 200) preview.push({});
      redraw();
    }
    checkingForm = false;
    redraw();
  }
  function warningBefore() {
    if (!preview.length && !checkingForm) return nothing;
    return html`<div class="adm-preview">${preview.map(row => html`<p class="ok-fill-note" role="status">${row.manage ? html`${D.before(row.name)} ${manage(row)}` : row.name ? D.unknown(row.name) : D.failed}</p>`)}
      ${checkingForm ? html`<p class="ok-fill-note" role="status">${D.reading}</p>` : nothing}</div>`;
  }
  const manage = row => html`<a href=${row.manage} target="_blank" rel="noopener noreferrer">${D.manageProject} ↗</a>`;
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
      name=${name} required maxlength=${url ? 512 : 60} .value=${value} autocomplete="off"></label>`;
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
  function list() {
    if (data === undefined) return nothing;
    if (!data) return warning();
    const exits = data.departures.filter(exit => exit.programs.some(pending));
    return html`<div class="adm-exits">
      ${exits.length ? html`<h2 class="ok-group">${D.title}</h2><ul class="ok-todos is-own">${exits.map(exit => {
        const person = admin.one(exit.user_id);
        return html`<li><span><b>${leads(person ?? { id: exit.user_id, name: exit.user_id }, "people")}</b>
          <small>${A.list(exit.programs.filter(pending).map(label))}</small></span></li>`;
      })}</ul>` : nothing}
      ${data.projects.length ? html`<h2 class="ok-group">${D.projects}</h2><ul class="ok-todos is-own">${data.projects.map(row => {
        const person = admin.one(row.person);
        return person ? html`<li><span><b>${leads(person, "people")}</b><small>${row.name}</small></span></li>` : nothing;
      })}</ul>` : nothing}
      <details class="ok-more-of"><summary>${D.applications}</summary><p>${D.detail}</p>
        <ul class="ok-todos">${data.programs.map(app => html`<li><span>
          <b>${app.manage ? open(app, app.application ? app.application.name + " · " + label(app) : label(app)) : label(app)}</b>
          <small>${T.all.kinds[app.kind]} · ${T.all.access[app.kind]}</small>
          ${app.manage ? html`<small>${D.remover(app.responsible || D.admin)} · ${new URL(app.manage).host}</small>` : nothing}</span>
          ${app.manage ? button({ label: D.edit, click: () => edit(app), disabled: writing }) : nothing}</li>`)}</ul>
        ${editing ? form() : button({ label: D.add, click: () => edit({}) })}
        ${problem ? warning() : nothing}
      </details></div>`;
  }
  const receipt = app => app.kind === "connected" && !app.finished.at ? D.verified(longMoment(app.checked))
    : D.confirmed(app.finished.name || app.finished.id, longMoment(app.finished.at ?? app.checked));
  const confirmOutside = (row, target) => !row.failed || checking.has(target.id ?? target.event) ? nothing
    : keyed(row.checked, html`<details class="adm-confirm"><summary>${D.confirmPlane}</summary>
        <small>${D.verifyOutside}</small>
        ${button({ label: D.confirmedOutside, disabled: writing, click: () => write({ action: "confirm", ...target, checked: row.checked }) })}
      </details>`);
  function person(one) {
    if (one.status !== "out") {
      const rows = data?.projects.filter(row => row.person === one.id);
      const closed = data?.confirmedProjects?.filter(row => row.person === one.id) ?? [];
      if (!rows?.length && !closed.length) return nothing;
      return html`<section class="ok-block-of adm-exit">
        ${rows.length ? html`<h3>${D.projects}</h3><ul class="ok-todos">${rows.map(row => {
          if (!row.manage) return html`<li><span><b>${row.name}</b><small>${D.needsTasks}</small></span></li>`;
          const busy = checking.has(row.id);
          return html`<li><span><b>${row.name}</b>
            <small role="status">${busy ? D.reading : row.failed ? D.failure(longMoment(row.failed)) : row.checked ? D.after(longMoment(row.checked)) : D.later}</small>
            ${row.previous ? html`<small>${D.previousProject}</small>` : nothing}
            ${manage(row)}${confirmOutside(row, { id: row.id })}</span>${button({ label: D.check, disabled: busy || writing, click: () => check({ action: "project", id: row.id }) })}</li>`;
        })}</ul>` : nothing}
        ${closed.length ? html`<details class="ok-more-of"><summary>${D.confirmedProjects}</summary><ul class="ok-todos">
          ${closed.map(row => html`<li><span><b>${row.name}</b><small>${receipt(row)}</small></span></li>`)}</ul></details>` : nothing}
        ${problem ? warning() : nothing}</section>`;
    }
    if (!data) return data === null ? warning() : html`<p class="ok-quiet">${D.checking}</p>`;
    const exit = data.departures.find(row => row.user_id === one.id);
    if (!exit) return nothing;
    const apps = exit.programs, left = apps.filter(pending), closed = apps.filter(app => app.finished);
    const integrated = apps.filter(app => app.kind === "integrated").map(label);
    return html`<section class="ok-block-of adm-exit">
      <p>${D.out(A.list(["OikSys", ...integrated]))} ${D.own}</p>
      ${admin.agents().length ? html`<p>${D.company}</p>` : nothing}
      <h3>${left.length ? D.pending : D.clear}</h3>
      <ul class="ok-todos">${left.map(app => {
        const automatic = app.kind === "connected", busy = automatic && checking.has(exit.event);
        const status = !automatic ? D.manual : busy ? D.reading : app.failed ? D.failure(longMoment(app.failed)) : app.checked ? D.still(longMoment(app.checked)) : D.later;
        return html`<li><span><b>${open(app)}</b><small>${D.remover(app.responsible || D.admin)}</small><small role="status">${status}</small>
          ${automatic ? confirmOutside(app, { event: exit.event }) : nothing}</span>
          ${button({ label: automatic ? D.check : D.done, disabled: busy || writing, click: () => automatic ? check({ action: "check", event: exit.event, program: app.id }) : write({ action: "done", event: exit.event, program: app.id }) })}</li>`;
      })}</ul>
      ${problem ? warning() : nothing}
      ${closed.length ? html`<details class="ok-more-of"><summary>${D.recorded}</summary><ul class="ok-todos">${closed.map(app => html`<li><span><b>${label(app)}</b>
        <small>${receipt(app)}</small></span></li>`)}</ul></details>` : nothing}
    </section>`;
  }
  return { update, list, person, warningBefore, kind };
}
