import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { button, loading, problemLine, icon } from "./work-controls.js";
import { face, agentFace } from "./faces.js";
import { found, reasons } from "./admin-model.js";
import { departurePrograms, programName as label } from "./departure-programs.js";
import A from "./es-admin.js";
import D from "./es-departures.js";
import T from "./es-work.js";
import P from "./es-admin-tabs.js";

const active = one => !one.guest && !one.unknown && !one.waiting && !one.unsure && ["in", "plane"].includes(one.status) && one.name;
const access = (permits, person) => {
  const { given, role } = reasons(permits, person);
  return new Set([...given, ...role].filter(line => line.limit.value.length).map(line => line.thing.id));
};

export function applicationsView({ admin, looks, exits, send, redraw, leads, mark, settings, more, row, lacks, drafts }) {
  const state = admin.state;
  const brand = document.querySelector(".ok-brand .ok-brand-mark")?.cloneNode(true) ?? html`<img src="/_frame/v1/brand/oiksys-mark-small.svg" alt="" width="72" height="72">`;
  let manual = false, picked = null, draft = null, writing = false, problem = "", done = "", link = "";
  // Keep only what was typed or picked in this tab. The program itself comes from a fresh administrator read.
  const key = "admin:application";
  let restored = false, fields = {};
  function remember() {
    const edit = draft && { id: draft.id, version: draft.version, fields };
    drafts.set(key, link || edit ? JSON.stringify({ link, edit }) : null);
  }
  function restore(data) {
    restored = true;
    let saved;
    try { saved = JSON.parse(drafts.get(key)); } catch { return; }
    if (typeof saved?.link !== "string") return;
    link = saved.link;
    const own = saved.edit;
    if (!own?.fields || !Number.isInteger(own.version)) return;
    const base = own.id ? data.programs.find(one => one.id === own.id) : {};
    fields = own.fields;
    draft = { ...(base ?? { custom: true }), ...fields, id: own.id, version: own.version };
    if ("responsible" in fields && !fields.responsible_id) delete draft.responsible_id;
    if (!base || own.version !== data.version) problem = P.stale;
  }
  const portrait = (person, size = "l") => face(looks.person(person), size);
  const title = person => person.mine ? A.you : person.name;
  const choose = app => {
    picked = app && { ...app, version: exits.current().version };
    problem = done = "";
    redraw();
  };
  const edit = app => {
    draft = { ...app, version: app.version ?? exits.current().version };
    fields = app.id ? {} : { url: link };
    remember();
    choose(null);
    document.querySelector(".adm-main .adm-program input")?.focus();
  };
  async function save(app, person, remove = false) {
    if (writing) return;
    if (app.version !== exits.current()?.version) { problem = P.stale; redraw(); return; }
    writing = true;
    problem = done = "";
    redraw();
    const { id, version, name, url, manage } = app;
    const body = remove ? { action: "remove", version, id } : {
      action: "save", version, id, name, url, manage,
      responsible: person?.name ?? app.responsible, responsible_id: person?.id ?? app.responsible_id,
    };
    const result = await send("/api/admin/departures", body).catch(() => null);
    if (result?.status === 200 && result.body?.saved === true) {
      if (!id) link = "";
      draft = picked = null;
      remember();
      done = remove ? P.removed : P.saved;
    } else problem = result?.status === 409 ? P.stale : result?.status === 400 ? D.invalid : D.failed;
    await exits.reload();
    writing = false;
    redraw();
  }
  const distinct = (one, team) => team.some(other => other.name === one.name && other.id !== one.id) ? html`<small>${one.id}</small>` : nothing;
  function editor(team) {
    const app = draft;
    const field = (key, text, type = "text") => html`<label>${text}<input name=${key} type=${type} maxlength=${type === "url" ? 512 : 60}
      ?disabled=${writing} required autocomplete="off" .value=${app[key] ?? ""} @input=${event => {
        fields[key] = app[key] = event.target.value;
        if (key === "responsible" && app.responsible_id) { delete fields.responsible_id; delete app.responsible_id; redraw(); }
        remember();
      }}></label>`;
    return keyed(app, html`<form class="adm-program" @submit=${event => {
      event.preventDefault();
      if (writing) return;
      const fields = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, value.trim()]));
      save({ ...app, ...fields });
    }}>
      ${!app.id || app.custom ? html`${field("name", D.name)}${field("url", D.url, "url")}` : html`<b>${label(app)}</b>`}
      ${app.kind === "connected" ? nothing : field("manage", D.manage, "url")}
      <div class="adm-choice"><strong>${P.choose}</strong>
        <div>${team.map(one => html`<button type="button" aria-pressed=${String(one.id === app.responsible_id)} ?disabled=${writing}
          @click=${() => { fields.responsible = app.responsible = one.name; fields.responsible_id = app.responsible_id = one.id; remember(); redraw(); }}>
          ${portrait(one)}<span>${title(one)}</span>${distinct(one, team)}</button>`)}</div></div>
      ${field("responsible", D.responsible)}
      <small>${P.later}</small>
      <div>${button({ label: D.save, type: "submit", variant: "primary", disabled: writing || problem === P.stale })}
        ${button({ label: D.cancel, disabled: writing, click: () => { draft = null; remember(); choose(null); } })}
        ${app.custom ? button({ label: D.remove, disabled: writing || problem === P.stale, click: () => save(app, null, true) }) : nothing}</div>
    </form>`);
  }
  const action = (text, click, disabled = false) => html`<button class="adm-text" type="button" ?disabled=${writing || disabled} @click=${click}>${text}</button>`;
  function assignment(app, team) {
    const person = team.find(one => one.id === app.responsible_id), open = picked?.id === app.id;
    return html`<div class="adm-responsible">${person ? portrait(person) : nothing}
      <b>${person?.mine ? P.mine : P.responsible(app.responsible || D.admin)}</b>
      <button class="adm-text" type="button" aria-expanded=${String(open)} ?disabled=${!!draft || writing}
        @click=${() => choose(open ? null : app)}>${P.change}</button></div>
      ${open ? html`<div class="adm-choice"><strong>${P.choose}</strong><small>${P.later}</small>
        <div>${team.map(one => html`<button type="button" ?disabled=${writing || one.id === app.responsible_id || picked.version !== exits.current().version}
          @click=${() => save(picked, one)}>${portrait(one)}<span>${title(one)}</span>
          ${distinct(one, team)}</button>`)}</div>
        ${action(app.kind === "connected" ? P.text : P.edit, () => edit(picked))}
        ${problem ? problemLine(problem) : nothing}</div>` : nothing}`;
  }
  function application(app, data, team, members, switches) {
    const id = app.personalKey ? app.id.slice(4) : app.application?.id ?? app.id, setting = switches.find(one => one.key === "agent_program." + id);
    const inside = app.kind === "connected" ? team.filter(one => one.plane?.active) : team.filter(one => members.get(one.id).has(id));
    const known = app.kind === "connected" ? state().has.plane === "ready" : app.kind === "integrated" && state().has.clients === "ready" && state().has.accounts === "ready";
    return html`<li class="adm-app" data-program=${app.id}>${mark(id, label(app))}
      <div><h4>${app.manage ? html`<a href=${app.manage} target="_blank" rel="noopener noreferrer">${label(app)} ↗</a>` : label(app)}</h4>
        ${app.personalKey ? html`<small>${P.personal}</small>` : !known ? html`<small>${P.unknown}</small>` : inside.length ? html`<div class="adm-faces" aria-label=${P.permitted}>
          ${inside.map(one => leads(one, "people", html`<span title=${one.name}>${portrait(one)}<span class="ok-sr">${one.name}</span></span>`))}</div>` : html`<small>${P.nobody}</small>`}
        ${data.departures.map(exit => {
          const pending = exit.programs.find(one => one.id === app.id && !one.finished && one.kind !== "integrated");
          const person = state().people.find(one => one.id === exit.user_id);
          return pending && person ? html`<p class="adm-still">${leads(person, "people", html`${portrait(person)}${pending.checked && !pending.failed && pending.kind === "connected" ? P.still(person.name) : P.check(person.name)}`)}</p>` : nothing;
        })}
        ${app.manage ? assignment(app, team) : nothing}
        ${setting ? html`<p>${leads({ id: null }, "agents", html`${agentFace(null, "m")}${setting.value ? P.on : P.off}` )}</p>` : nothing}
      </div></li>`;
  }
  return function applications() {
    const data = exits.current(), { filter, people, permits } = state();
    if (data === undefined) return loading();
    if (!data) return problemLine(D.unavailable, button({ label: T.retry, click: () => exits.reload() }));
    if (!restored) restore(data);
    const team = people.filter(active), members = new Map(team.map(one => [one.id, access(permits, one)]));
    const groups = new Map(), { all, closed: auto, open } = departurePrograms(data.programs, data.cards);
    for (const app of open) {
      const key = app.responsible_id ?? "text:" + (app.responsible || D.admin);
      if (!groups.has(key)) groups.set(key, { name: app.responsible || D.admin, person: team.find(one => one.id === app.responsible_id), apps: [] });
      groups.get(key).apps.push(label(app));
    }
    const shown = all.filter(app => (!manual || app.kind !== "integrated") && found([{ name: [label(app), app.application?.name, app.responsible, T.all.kinds[app.kind],
      ...team.filter(person => app.kind === "integrated" && members.get(person.id).has(app.id)).map(person => person.name)].join(" ") }], filter).length);
    return html`<aside class="adm-rail">
      <header><h2>${A.views.programs}</h2><button type="button" aria-pressed=${String(manual)} @click=${() => { manual = !manual; redraw(); }}>${P.manual}</button></header>
      <label class="adm-find">${icon("search")}<input type="search" aria-label=${P.filter} placeholder=${P.search} .value=${filter} @input=${event => admin.filter(event.target.value)}></label>
      <div class="adm-links"><h3>${P.ifLeaving}</h3>
        ${[...groups.values()].map(({ person, name, apps }) => html`<div class="adm-who">${person ? portrait(person) : mark("profile")}
          <span><b>${person?.mine ? A.you : name}</b><small>${A.list(apps)}</small></span></div>`)}
        ${auto.length ? html`<div class="adm-who">${brand}<span><b>OikSys</b><small>${P.closed(A.list(auto.map(label)))}</small></span></div>` : nothing}
        ${more.topics(row, admin.topics().filter(one => one.id !== "programs"))}
      </div>
      <form class="adm-add" @submit=${event => { event.preventDefault(); if (!draft && !writing) edit({ url: link }); }}>
        <input aria-label=${P.link} type="url" .value=${link} placeholder=${P.link} maxlength="512" @input=${event => { link = event.target.value; remember(); }}>
        ${button({ label: P.add, type: "submit", variant: "primary", disabled: writing || !!draft })}</form>
    </aside>
    <div class="adm-main">${lacks()}<h2>${auto.length ? P.headline(auto.length, open.length) : open.length ? P.onlyManual(open.length) : P.empty}</h2>
      ${draft ? editor(team) : nothing}
      ${problem && !picked ? problemLine(problem) : done ? html`<p role="status">${done}</p>` : nothing}
      ${!shown.length && all.length ? html`<p role="status">${P.noMatch}</p>` : nothing}
      <div class="adm-kinds">${["integrated", "connected", "link"].map(kind => {
        const rows = shown.filter(one => one.kind === kind);
        return rows.length ? html`<section class="adm-kind" data-kind=${kind}><h3>${T.all.kinds[kind]}</h3><p>${P.why[kind]}</p>
          <ul>${rows.map(app => application(app, data, team, members, settings()))}</ul></section>` : nothing;
      })}</div>
    </div>`;
  };
}
