// OikSys frame v1 · Administración, GitHub: what is drawn in its panel. What it does is in admin-github.js.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import G from "./es-admin-github.js";
import { button, problemLine } from "./work-controls.js";

const LEFT_OVER = new Set(["expired", "session", "code_refused", "other_organisation", "other_permissions", "strange_answer", "down"]);

export function githubPanel({ admin, moment }) {
  let written = null, open = false;
  const again = () => admin.filter(admin.state().filter), quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
  const out = (address, text) => html`<a href=${address} target="_blank" rel="noopener">${text}</a>`;

  const nameIn = (own) => own.pending ?? own.organisation ?? own.left ?? "";
  function connectForm(own) {
    const busy = own.doing === "begin", wrong = own.problem === "wrong";
    return html`<form class="ok-fill" novalidate @submit=${(event) => { event.preventDefault(); admin.github.begin(written ?? nameIn(own)); }}>
      <p class="ok-panel-text">${G.before}</p>
      <ol class="adm-steps">${G.steps.map(([text, name, rest], i) => html`<li>${text}${name ? html`<b lang="en">${name}</b>` : nothing}${rest ?? nothing}${i === 1 ? html`<b lang="en">${G.install}</b>.` : nothing}</li>`)}</ol>
      <p class="ok-fill-note">${G.what}</p>
      <label><span>${G.field}</span><input type="text" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="100" aria-describedby="github-hint" aria-invalid=${wrong ? "true" : nothing} .value=${written ?? nameIn(own)} @input=${(event) => { written = event.target.value; }}><small class="adm-hint" id="github-hint">${G.hint}</small></label>
      ${wrong ? problemLine(G.wrong) : nothing}
      <div class="adm-save">${button({ label: busy ? G.going : G.connect, type: "submit", variant: "primary", disabled: Boolean(own.doing) })}</div></form>`;
  }
  function now(own) {
    if (!own.by) return own.pending ? nothing : quiet(G.none);
    const said = G.states[own.state], when = own.looked ? G.read(moment(own.looked)) : G.never;
    return html`<section class="ok-block-of"><header><h3>${G.now}</h3></header>
      <ul class="ok-todos"><li><span><b>${own.organisation}</b><small><span role="status">${own.doing === "look" ? G.reading(own.organisation) : when}</span></small></span>
        ${own.can && own.by === "app" ? html`<span class="adm-do">${button({ label: G.end, disabled: Boolean(own.doing), click: () => admin.ask("githubOff", { organisation: own.organisation }) })}</span>` : nothing}</li></ul>
      ${said && own.doing !== "look" ? problemLine(said) : nothing}
      ${own.by === "app" && own.all === false ? html`<p class="ok-note">${G.some}</p>` : nothing}
      ${own.by === "server" ? quiet(G.server) : nothing}
      ${own.by === "app" && own.manage ? out(own.manage, G.manage) : nothing}</section>`;
  }
  function left(own) {
    if (!own.left || !own.manage) return nothing;
    const [start, link, end] = G.delete;
    return html`<section class="ok-block-of"><p class="ok-note">${G.left(own.left)}</p><ol class="adm-steps"><li>${start}${out(own.manage, link)}${end}</li><li>${G.deleteThen}</li></ol></section>`;
  }
  /** Created and not installed: one step is missing, and what was connected goes on meanwhile. */
  function half(own) {
    if (!own.pending || !own.can) return nothing;
    return html`<section class="ok-block-of"><p class="ok-note">${G.half(own.pending)}</p>
      ${own.problem === "not_installed" ? problemLine(G.still) : nothing}
      <div class="ok-fill-end">${button({ label: G.checked, disabled: Boolean(own.doing), click: admin.github.finish })}<a class="ok-btn is-primary" href=${own.install}>${G.go}</a></div></section>`;
  }
  return function github() {
    const own = admin.state().github;
    if (!own?.kind) return html`<div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div>`;
    const problem = own.problem && !["wrong", "not_installed"].includes(own.problem) ? G.problems[own.problem] ?? G.problems.down : null;
    const said = html`${problem ? html`${problemLine(problem)}${LEFT_OVER.has(own.problem) ? quiet(G.unused) : nothing}` : nothing}${own.done && own.organisation ? html`<p class="ok-note" role="status">${G.done(own.organisation)}</p>` : nothing}`;
    if (own.kind === "down") return html`${said}${problemLine(G.down, html`<button type="button" @click=${admin.github.load}>${T.retry}</button>`)}`;
    // The form is what there is to do when nothing works. Otherwise it waits behind its name.
    const closed = own.pending ? G.over : own.by === "app" ? (own.state === "key_refused" ? G.again : G.other) : null;
    const form = !own.can ? quiet(A.only.setting(admin.owners())) : closed ? html`<details class="ok-more-of" ?open=${open || (own.problem && own.problem !== "not_installed")} @toggle=${(event) => { if (open !== event.target.open) { open = event.target.open; again(); } }}><summary>${closed}</summary>${connectForm(own)}</details>` : html`<section class="ok-block-of"><header><h3>${G.title}</h3></header>${connectForm(own)}</section>`;
    return html`${said}${half(own)}${now(own)}${left(own)}${form}`;
  };
}
