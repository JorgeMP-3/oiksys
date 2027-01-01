// The first steps before a client has work. Its own editors keep the drafts throughout the visit.
import { html, nothing } from "./lib/lit-html.js";
import { agentFace, face, logo } from "./faces.js";
import { button, doneLine, icon, loading, problemLine, programIcon } from "./work-controls.js";
import { callsOf } from "./client-model.js";
import { firstTitle } from "./client-first.js";
import { MOST } from "./client-card-model.js";
import { readLogo } from "./company-logo.js";
import { momentOf } from "./clients-context.js";
import F from "./es-client-first.js";
import R from "./es-client-readers.js";
import C from "./es-client.js";
import K from "./es-context.js";
import P from "./es-proposed.js";
import PAGES from "./pages.js";

export function firstView({ first, clients, manages, known, asked, offered, proposed, card, context, people, data, admin, draw }) {
  // A file can take long enough for the client, the form or what was in it to have changed.
  async function picture(event, state) {
    const input = event.target, [file] = input.files, { id } = state.client, before = card.form();
    input.value = "";
    if (!file || state.reading || before?.saving) return;
    state.reading = true;
    draw();
    let chosen, problem;
    try { chosen = await readLogo(file); } catch ({ kind }) { problem = { kind: "field", field: C.card.problems[kind] ? kind : "type" }; }
    state.reading = false;
    if (state !== first.current() || before !== card.form()) return draw();
    // Never publish changes that were set aside in the full editor.
    const inline = !card.draft(id, "card") && !problem;
    card.open(id, "card", null, inline);
    if (problem) return card.say(problem);
    card.choose(chosen);
    if (inline) card.save();
  }
  const mark = (state, look) => html`<label class="ok-first-logo">${logo(look, "l")}<u>${look.logo ? F.replace : F.logo}</u>
    <input type="file" accept="image/*" ?disabled=${state.reading || card.form()?.saving} @change=${event => picture(event, state)}></label>`;
  function contact({ client: { id }, sharing }, contacts) {
    const current = card.form(), inline = current?.inline && current.client === id && current.kind === "contact";
    const fields = inline ? current.fields : card.draft(id, "contact")?.fields ?? {}, made = momentOf(sharing?.made, Date.now(), data.time_zone);
    const start = () => { if (!inline) card.open(id, "contact", null, true); };
    const field = (name, label) => html`<input name=${name} aria-label=${label} placeholder=${label} autocomplete="off" maxlength=${MOST[name]}
      inputmode=${name === "phone" ? "tel" : nothing} ?readonly=${current?.saving} .value=${fields[name] ?? ""}
      @input=${event => { const value = event.target.value; start(); card.type({ [name]: value }); }}>`;
    const save = event => {
      event.preventDefault();
      if (!fields.name?.trim()) return event.target.elements.namedItem("name").focus();
      start();
      card.save();
    };
    return html`${contacts ?? html`<form class="ok-first-call" data-ok-kept @submit=${save}><b>${F.call}</b>
      ${field("name", F.name)}${field("role", F.role)}${field("phone", F.phone)}${fields.email ? field("email", C.contact.email) : nothing}
      ${button({ label: F.save, type: "submit", disabled: current?.saving })}</form>`}
      ${made ? html`<p class="ok-first-date">${F.made(made)}</p>` : nothing}`;
  }

  // Both writing places are the same draft. A cue gives it a title without putting the title in the text.
  function write(state, big, count = 0) {
    const { id } = state.client, own = context.noted(id), { title = "", text = "", saving, problem } = own ?? {};
    const change = event => context.note(id, { text: event.target.value });
    const save = event => {
      event.preventDefault();
      if (!text.trim()) return event.target.querySelector("textarea").focus();
      if (!title.trim()) context.note(id, { title: firstTitle(text) || F.known });
      context.noteSave(id, false, F.saved);
    };
    const bad = problem?.kind === "noTitle" || problem?.kind === "longTitle";
    return html`<form class=${big ? "ok-first-write" : "ok-first-quick"} data-ok-kept @submit=${save}>
      ${title || state.edit || bad ? html`<input type="text" aria-label=${K.form.title} placeholder=${C.known.title} autocomplete="off" ?readonly=${saving} .value=${title}
        @input=${event => { state.edit = true; context.note(id, { title: event.target.value }); }}>` : nothing}
      <textarea rows="1" ?readonly=${saving} aria-label=${!big ? F.write : count ? F.another : F.known} placeholder=${big ? F.example(count) : F.another}
        .value=${text} @input=${change} @keydown=${event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) save(event); }}></textarea>
      ${button({ label: saving ? K.busy.saving : F.save, type: "submit", variant: "primary", disabled: saving })}
      ${!big && own && !title && !state.edit ? button({ label: F.change, variant: "quiet", disabled: saving, click: () => { state.edit = true; draw(); document.querySelector(".ok-first-quick input")?.focus(); } }) : nothing}
      ${problem ? known.why(own) : nothing}
    </form>`;
  }
  function notes(state, said) {
    const { id } = state.client, own = context.noted(id);
    // Returning to existing notes keeps the ordinary editor, including confirmation and the folder cue.
    state.hadNotes ??= said.texts.length > 0;
    if (state.hadNotes) return known.column(said, id);
    const cue = title => {
      if (!own?.title || (!own.text && F.cues.includes(own.title))) context.note(id, { title });
      document.querySelector(".ok-first-quick textarea")?.focus();
    };
    if (said.texts.length) return known.column(said, id, nothing, write(state, false));
    return html`<div class="ok-cl-scroll"><h3 class="ok-cl-h" id="ok-b-context" tabindex="-1">${K.name}</h3>
      <div class="ok-first-cues"><p>${F.empty}</p>${F.cues.map(title => html`<button type="button" @click=${() => cue(title)}>${title}</button>`)}</div>
      ${asked.talks(id)}${asked.own(id)}<div class="ok-known-do">${asked.button(id)}</div>
      ${known.agentLine(id, false)}</div>${write(state, false)}`;
  }

  const agent = () => agentFace(people.of(data.person), "l");
  function lead(state, count, warning) {
    const { client: { name, id }, agent: connected } = state, prompt = F.prompt(name), waiting = proposed.of(id).waiting?.length;
    const copy = async () => {
      try { await navigator.clipboard.writeText(prompt); state.copied = true; } catch { state.copied = false; }
      draw();
    };
    const see = async () => {
      if (state.checking) return;
      state.checking = true;
      draw();
      await proposed.again(id);
      state.checking = false;
      if (state !== first.current()) return;
      if (offered.waits(id)) return offered.review();
      state.result = proposed.of(id).kind === "ready" ? F.none : F.check;
      draw();
    };
    const manual = () => { state.manual = true; draw(); document.querySelector(".ok-first-write textarea")?.focus(); };
    const has = connected?.has && location.hash !== "#sin-agente";
    state.manual ??= location.hash === "#a-mano" || Boolean(context.noted(id));
    const mine = !has || state.manual;
    if (waiting) return html`<section class="ok-first-start is-proposed"><div>${warning}<h3>${P.title(waiting)}</h3>
      <p class="ok-first-hint">${agent()}${F.proposals}</p>${button({ label: F.open, click: offered.review })}</div></section>`;
    return html`<section class="ok-first-start"><div>${warning}<h3>${count ? F.count(count) : F.title}</h3>
      ${!connected ? loading() : mine ? html`${write(state, true, count)}
        ${has ? html`<p class="ok-first-hint"><button type="button" @click=${() => { state.manual = false; draw(); }}>${F.agent}</button></p>`
          : connected.connects ? html`<p class="ok-first-hint">${icon("agent")}<span>${F.easier} <a href=${PAGES.perfil + "?ver=agente"}>${F.connect}</a></span></p>` : nothing}`
        : html`<div class="ok-first-paper"><p>${agent()}<span><b>${F.starts}</b>${F.give}</span></p>
          <p>${prompt}</p>
          <div class="ok-known-do">${button({ label: state.copied ? F.copied : F.copy, variant: "primary", click: copy })}
            ${state.copied !== undefined ? button({ label: F.see, click: see, disabled: state.checking }) : nothing}</div>
          ${state.copied === false ? problemLine(F.failed) : nothing}${state.result ? html`<p role="status">${state.result}</p>` : nothing}</div>
          <p class="ok-first-hint">${F.paste}</p><p class="ok-first-hint"><button type="button" @click=${manual}>${F.mine}</button></p>`}
    </div></section>`;
  }

  function readers(state) {
    // Only the administrator gets possible additions. Others see the same readers as on the ordinary page.
    const group = !manages && clients.answer("colleagues");
    const rows = state.sharing?.people ?? (group?.kind === "ready" && !group.unnamed
      ? group.people.map(row => ({ id: row.id, display_name: row.name, sees: true })) : null);
    if (!rows) return nothing;
    const call = callsOf(rows.map(row => row.display_name));
    const label = row => call(row.display_name) || F.someone;
    const editable = rows.filter(row => row.editable), inherited = editable.filter(row => row.inherited), project = rows.filter(row => row.in_plane_project);
    // Group matching applications in the preview. The confirmation names the chosen person's actions.
    const groups = new Map();
    for (const row of editable) {
      if (row.sees || !row.opens.length) continue;
      const key = JSON.stringify(row.opens.map(app => app.id));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    const warnings = [...groups.values()].map(group => F.opens(group.map(label), group[0].opens));
    if (!manages && !rows.length) warnings.push(R.card);
    if (inherited.length) warnings.push(F.own(inherited.map(label)));
    if (project.length) warnings.push(F.throughPlane(project.map(label)));
    const status = row => {
      if (!manages) return R.reads;
      if (row.all) return F.all;
      if (row.in_plane_project) return row.sees ? F.alsoProject : F.project;
      return row.sees ? F.granted : F.denied;
    };
    const entry = row => {
      const shown = html`${face(people.of(row), "l")}<b>${label(row)}</b><small>${status(row)}</small>`;
      return row.editable ? html`<button type="button" class="ok-first-person" title=${row.display_name} aria-pressed=${String(row.sees)}
        aria-describedby=${warnings.length ? "ok-first-effects" : nothing} ?disabled=${state.busy} @click=${() => first.change(state, row)}>${shown}</button>`
        : html`<div class="ok-first-person" title=${row.display_name}>${shown}</div>`;
    };
    const title = manages ? F.who(rows.filter(row => row.sees || row.in_plane_project).map(label)) : rows.length ? R.also(rows.length) : R.solo;
    return html`<section class="ok-cl-part ok-first-people"><h3 class="ok-cl-h">${title}</h3>
      ${editable.length ? html`<p>${F.hint}</p>` : nothing}
      <div>${rows.map(entry)}</div>
      ${warnings.length ? html`<p id="ok-first-effects">${warnings.map(line => html`<span>${line}</span>`)}</p>` : nothing}</section>`;
  }
  function notice() {
    const state = first.current(), done = state?.notice;
    if (!done) return null;
    const change = done.person?.in_plane_project ? (done.give ? F.listed : F.unlisted) : (done.give ? F.gave : F.took);
    const name = done.issue ? F[done.issue] : change(callsOf(state.sharing.people.map(row => row.display_name))(done.person.display_name), state.client.name);
    const title = done.give && done.person.opens.length ? F.opened(done.person.opens) : "";
    return doneLine({ done: { title }, name, undo: done.undo, dismiss: () => { state.notice = null; draw(); } });
  }
  function work({ client }, app, figures) {
    const link = (item, href, [title, line], out = false) => html`<a href=${href} target=${out ? "_blank" : nothing} rel=${out ? "noopener noreferrer" : nothing}>
      <span class="ok-first-icon" aria-hidden="true">${programIcon(item.icon, item.label)}</span><span><b>${title}</b><small>${line}</small></span></a>`;
    const first = ["campaigns", "appointments"].flatMap(id => {
      const item = app(id);
      return item?.href ? [link(item, item.href + "?client=" + encodeURIComponent(client.id), F[id])] : [];
    });
    const tasks = app("plane-tasks"), plane = { icon: "plane", label: F.plane }, root = (client.plane || tasks) && data.plane && data.workspace && data.plane + "/" + encodeURIComponent(data.workspace) + "/";
    if (client.plane && root) first.push(link(plane, root + "projects/" + encodeURIComponent(client.plane) + "/issues/", [F.tasks, F.plane], true));
    else if (root && admin) first.push(link(plane, admin, [F.tasks, F.link]));
    else if (tasks || root) first.push(link(plane, tasks?.href ?? root, [F.tasks, F.plane], !tasks));
    return first.length || figures !== nothing ? html`<section class="ok-cl-part ok-first-work"><h3 class="ok-cl-h">${F.work}</h3><div class="ok-first-apps">${first}</div>${figures}</section>` : nothing;
  }
  return { seen: first.seen, here: id => first.current()?.client.id === id, mark, contact, notes, notice,
    main: (state, said, app, warning, figures) => html`${lead(state, said.texts.length, warning)}${readers(state)}${work(state, app, figures)}` };
}
