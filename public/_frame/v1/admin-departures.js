import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { button } from "./work-controls.js";
import { longMoment } from "./work-dates.js";
import D from "./es-departures.js";
import A from "./es-admin.js";

const path = "/api/admin/departures";
const label = one => one.name || (one.id === "vault" ? D.account : D.mail);
const pending = one => one.kind !== "integrated" && !one.finished;
const open = app => html`<a href=${app.manage} target="_blank" rel="noopener noreferrer">${label(app)} ↗</a>`;

// The list and the checks are independent of taking access away. A return from an outside program checks Plane again.
export function departurePanel({ admin, read, send, redraw, leads }) {
  let data, previous, editing, problem, writing = false, reading = 0;
  const checking = new Set();
  async function load(look = false) {
    const round = ++reading, answer = await read(path).catch(() => null);
    if (round !== reading) return;
    data = answer?.schema_version === "oiksys.departures.v1" ? answer : null;
    redraw();
    if (!look || !data) return;
    for (const exit of data.departures) {
      if (round !== reading) break;
      const app = exit.programs.find(one => pending(one) && one.kind === "connected");
      if (app) await check(exit, app, false);
    }
    if (round === reading && data.departures.some(exit => exit.programs.some(one => pending(one) && one.kind === "connected"))) await load();
  }
  async function check(exit, app, refresh = true) {
    if (checking.has(exit.event)) return;
    checking.add(exit.event);
    redraw();
    const result = await send(path, { action: "check", event: exit.event, program: app.id }).catch(() => null);
    checking.delete(exit.event);
    if (result?.status !== 200) problem = D.failed;
    if (refresh) await load();
  }
  function update() {
    const state = admin.state();
    if (state.kind !== "ready") { data = previous = undefined; reading++; return; }
    const key = state.people.filter(one => one.status === "out").map(one => one.id).join(",");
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
      <details class="ok-more-of"><summary>${D.applications}</summary><p>${D.detail}</p>
        <ul class="ok-todos">${data.programs.filter(pending).map(app => html`<li><span><b>${open(app)}</b>
          <small>${app.responsible || D.admin} · ${new URL(app.manage).host}</small></span>
          ${button({ label: D.edit, click: () => edit(app), disabled: writing })}</li>`)}</ul>
        ${editing ? form() : button({ label: D.add, click: () => edit({}) })}
        ${problem ? warning() : nothing}
      </details></div>`;
  }
  function person(one) {
    if (one.status !== "out") return nothing;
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
        return html`<li><span><b>${open(app)}</b><small>${app.responsible || D.admin}</small><small role="status">${status}</small></span>
          ${button({ label: automatic ? D.check : D.done, disabled: busy || writing, click: () => automatic ? check(exit, app) : write({ action: "done", event: exit.event, program: app.id }) })}</li>`;
      })}</ul>
      ${problem ? warning() : nothing}
      ${closed.length ? html`<details class="ok-more-of"><summary>${D.recorded}</summary><ul class="ok-todos">${closed.map(app => html`<li><span><b>${label(app)}</b>
        <small>${app.kind === "connected" ? D.verified(longMoment(app.checked)) : D.confirmed(app.finished.name || app.finished.id, longMoment(app.checked))}</small></span></li>`)}</ul></details>` : nothing}
    </section>`;
  }
  return { update, list, person };
}
