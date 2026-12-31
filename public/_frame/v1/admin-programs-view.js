// OikSys frame v1 · Administración, the actions of a program of outside under its switch: what is drawn. What it does is in admin-programs.js.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import P from "./es-admin-programs.js";
import T from "./es-work.js";
import { accountAt, changeOf } from "./admin-programs.js";
import { quoted } from "./agent-reads.js";
import { button, problemLine } from "./work-controls.js";

// What was read this long ago may not be how the program is now.
const OLD = 10 * 60_000;
const day = (at) => { const one = new Date(at); return "el " + new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", ...(one.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }).format(one); };

export function programsPanel({ admin, moment }) {
  const pieces = (all) => all.map((one) => (one.apart ? html`<mark class="ok-apart">${one.text}</mark>` : one.text));
  /** What the program says of an action, whole. It is in the language of whoever wrote it. */
  const asksOf = (asks) => (asks.length ? html`<ul>${asks.map((one) => { const type = P.type(one.type), what = html`<code><bdi>${one.name}</bdi></code>`; return html`<li>${one.apart ? html`<mark class="ok-apart">${what}</mark>` : what} <span>${[type, one.required ? P.needed : P.free].filter(Boolean).join(", ")}</span>${one.description ? html`<small><bdi>${one.apart ? html`<mark class="ok-apart">${one.description}</mark>` : one.description}</bdi></small>` : nothing}</li>`; })}</ul>` : html`<p>${P.nothing}</p>`);
  const said = ({ description, asks }) => html`<blockquote class="adm-said"><p dir="auto">${Array.isArray(description) ? (description.length ? pieces(description) : P.none) : description || P.none}</p><h5>${P.asks}</h5>${asksOf(asks)}</blockquote>`;

  function compared(one, program) {
    const { sides, deep, hidden } = changeOf(one);
    return html`<p class="ok-quiet">${P.whose(program)}${hidden ? "" : " " + P.apart}</p>
      ${hidden ? html`<p class="ok-note">${P.hidden}</p>` : deep ? html`<p class="ok-quiet">${P.deep}</p>` : nothing}
      <div class="adm-sides">${sides.map((side, n) => html`<section><h4>${n ? P.now : P.before(one.since && day(one.since))}</h4>${deep && !hidden ? html`<blockquote class="adm-said"><p dir="ltr"><code>${pieces(side.schema)}</code></p></blockquote>` : said(side)}</section>`)}</div>`;
  }
  /** The button that is pressed goes away when a change is decided: the focus stays with its action. */
  const turn = (address, one, on) => async (event) => {
    const row = event.currentTarget.closest("[data-action]");
    await admin.programs.turn(address, one, on);
    if (row?.isConnected && !row.contains(document.activeElement) && document.activeElement === document.body) (row.querySelector(".adm-do button") ?? row.querySelector("b")).focus();
  };
  function action(address, one, { program, busy, problem }) {
    const { state, writes } = one, wrong = problem?.name === one.name ? problemLine(P.problems[problem.kind], problem.kind === "unknown" ? html`<button type="button" @click=${() => admin.programs.load(address)}>${T.retry}</button>` : nothing) : nothing;
    const does = (text, on) => button({ label: text, about: one.words, disabled: Boolean(busy), click: turn(address, one, on) });
    const how = state === "on" && one.since ? P.since(day(one.since)) : typeof P.states[state] === "function" ? P.states[state](program) : P.states[state];
    return html`<li data-action=${one.name} data-state=${state}><span><b tabindex="-1">${one.words}</b><small><span>${P.writes[writes]}</span><span ?data-late=${state === "changed"}>${how}</span></small></span>
      ${state === "off" ? html`<span class="adm-do">${does(P.on, true)}</span>` : state === "on" || state === "missing" && one.since ? html`<span class="adm-do">${does(P.off, false)}</span>` : nothing}
      ${state === "changed" ? html`<div class="adm-change">${one.back ? html`<p class="ok-note">${P.back(program)}</p>${said(one.now)}` : compared(one, program)}<div class="ok-known-do">${does(one.back ? P.on : P.accept, true)}${does(P.leave, false)}</div></div>`
        : one.now ? html`<details class="ok-more-of"><summary>${P.says(program)}</summary>${said(one.now)}</details>` : nothing}
      ${wrong}</li>`;
  }
  function one(setting, compact) {
    const address = setting.actions, own = admin.state().programs[address], name = own?.program ?? setting.label, retry = html`<button type="button" @click=${() => admin.programs.load(address)}>${T.retry}</button>`;
    const heading = compact ? nothing : html`<h3>${P.title(name)}</h3>`;
    const connect = html`<a class="ok-btn" href=${accountAt(address)}>${P.connect(name)}</a>`;
    if (!own || own.kind === "loading") return html`<section class="ok-block-of"><header>${heading}</header><div class="ok-block-wait" aria-hidden="true"><i></i><i></i></div></section>`;
    if (own.kind !== "ready") return html`<section class="ok-block-of"><header>${heading}</header>${own.kind === "denied" ? html`<p class="ok-note">${P.denied(name)}</p>` : problemLine(P.down(name), retry)}</section>`;
    const changed = own.actions.filter(({ state }) => state === "changed"), unseen = own.actions.every(({ state }) => state === "unseen"), old = !unseen && own.seen && Date.now() - Date.parse(own.seen) > OLD;
    return html`<section class="ok-block-of adm-actions"><header>${heading}${own.seen && !unseen ? html`<span>${P.seen(moment(own.seen))}</span>` : nothing}</header>
      ${setting.value ? nothing : html`<p class="ok-note">${P.turnedOff(name)}</p>`}
      ${changed.length ? html`<p class="ok-alert is-warn" role="status"><span>${P.alert(changed.map(({ words }) => quoted(words)), name)}</span></p>` : nothing}
      ${unseen ? html`<p class="ok-note">${P.unseen(name)}</p><p>${connect}</p>` : old ? html`<p class="ok-note">${P.old(name)}</p><p>${connect}</p>` : nothing}
      <ul class="ok-todos">${repeat([...changed, ...own.actions.filter((each) => !changed.includes(each))], ({ name: id }) => id, (each) => action(address, each, own))}</ul>
      ${own.others ? html`<p class="ok-quiet">${P.others(own.others, name)}</p>` : nothing}</section>`;
  }
  /** A bot of the company has no actions to choose: only a page where its key is put, that is the same for everybody. */
  const botOf = ({ label, bot, value }) => html`<section class="ok-block-of"><header><h3>${P.bot(label)}</h3></header>
    <p class="ok-note">${value ? P.botAbout : P.botOff}</p><p><a class="ok-btn" href=${bot}>${P.botPage}</a></p></section>`;
  function folded(setting) {
    const own = admin.state().programs[setting.actions], name = own?.program ?? setting.label;
    const changed = own?.actions?.some(action => action.state === "changed");
    return html`<details class="adm-fold"><summary>${P.title(name)}${changed ? html`<small data-late>${P.changed([name])}</small>` : nothing}</summary>
      ${one(setting, true)}</details>`;
  }
  return (topic) => [...topic.settings.filter(({ actions }) => actions).map(setting => topic.compact ? folded(setting) : one(setting, false)), ...topic.settings.filter(({ bot }) => /^\/[a-z0-9-]+\/_key\/$/.test(bot ?? "")).map(botOf)];
}
