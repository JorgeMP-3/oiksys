// The choices are always those of this connection, identified by their stamps. A folded group
// remembers how the person left it across reads and writes, including a partial refusal.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { apart, lacksMail, mayDo, missing, programsOf, when } from "./agents-model.js";
import { icon, programIcon, problemLine } from "./work-controls.js";
import { quoted } from "./agent-reads.js";
import T from "./es-profile.js";

const d = T.agent.door;
const signs = { "oiksys-activity": "task", "oiksys-home": "home", oiksys: "search", appointments: "calendar", "plane-tasks": "plane", mail: "mail", telegram: "chat", canales: "chat", campaigns: "piece", adverts: "ads" };
export function programSign(id, name, sign) {
  return html`<span class="ok-profile-sign" role="img" aria-label=${name} title=${name}>${programIcon(signs[id] ?? sign ?? id, name)}</span>`;
}

export const leftOf = ({ left, some }) => problemLine(some || left.length === 1 ? d.left(T.list(left.map((purpose) => `«${purpose}»`)), some) : d.leftAll);
export const inGroup = (problem, one, proposal) => problem?.kind === "left" && problem.agent === one.id && problem.proposal === proposal;

/** Two groups for each agent. When a group has no decision yet, leave it open to choose. */
export function grantView(profile, redraw, readOnly) {
  const unfolded = new Map(), wide = matchMedia("(min-width: 2200px) and (min-height: 900px)");
  let cutting = null, lastPress = null, held = null;
  // A fast reply can arrive before the second half of a double press.
  function twice(event) {
    if (!event.detail) return false;
    const { clientX: x, clientY: y, timeStamp: at } = event, last = lastPress;
    lastPress = { x, y, at };
    return last && (event.detail > 1 || event.pointerType === "touch") && at - last.at < 500 && Math.hypot(x - last.x, y - last.y) < 12;
  }
  async function press(event, one, choices) {
    if (twice(event) || profile.state().busy) return;
    const target = event.currentTarget, summary = target.closest("details").querySelector("summary");
    // A group button disappears when its last choice is allowed. Its summary stays in place,
    // also on a phone where tapping a button does not always put the focus there.
    held = Array.isArray(choices) ? summary : target;
    try {
      if (Array.isArray(choices)) await profile.allowAll(one, choices);
      else await profile.readAccess(one, choices);
    } finally { held = null; }
    if (document.activeElement === document.body) (target.isConnected ? target : summary).focus({ preventScroll: true });
  }
  function group(one, index, proposal, rows, { busy, problem }) {
    if (!rows.length) return nothing;
    const key = one.id + proposal, title = proposal ? d.toPrepare : d.toRead, apps = programsOf(rows);
    const count = rows.filter(row => row.allowed).length, allowed = apps.filter(app => app.rows.some(row => row.allowed)).map(app => app.name);
    const give = missing(rows.filter(row => !row.disabled)), name = d.allowAll(give.length);
    if (!unfolded.has(key)) unfolded.set(key, !index && (wide.matches || !count));
    const choice = read => {
      const first = read.purpose.indexOf(" "), label = read.allowed ? d.stopRead : d.allowRead;
      const separate = read.id === "slack.recent@1" ? d.channelApart : read.id?.startsWith("mail.") ? d.mailApart : d.apart;
      const reason = lacksMail(read, one.reads) ? d.lacksMail : rows.length > 1 && apart(read) && !read.allowed && !read.disabled ? separate : null;
      const notes = [read.allowed ? d.allowed : count ? d.notGiven : null, reason].filter(Boolean);
      return html`<li><button type="button" class="ok-grant" aria-label=${label + " · " + read.purpose} aria-description=${notes.join(" ") || nothing}
        aria-pressed=${String(read.allowed)} ?disabled=${!!busy} @click=${event => press(event, one, read)}>
        <span>${first > 0 ? read.purpose.slice(0, first + 1) : ""}<b>${read.purpose.slice(first + 1)}</b>
          <small>${notes.map(note => html`<span>${note}</span> `)}</small></span><i aria-hidden="true"></i></button></li>`;
    };
    const program = app => {
      const off = app.rows.find(row => row.disabled)?.disabled;
      return html`<div class="ok-grant-app" ?data-off=${!!off} role="group" aria-label=${off ? d.programOff(app.name) : app.name}>
        ${programSign(app.id, app.name)}<div>${off ? html`<p>${d.paused}</p>` : nothing}
        <ul>${repeat(app.rows, row => row.stamp, choice)}</ul></div></div>`;
    };
    return html`<details class="ok-let" role="group" aria-label=${title} ?data-prepare=${proposal}
      ?open=${unfolded.get(key)} @toggle=${event => unfolded.set(key, event.target.open)}>
      <summary><h4>${title}</h4><b>${count ? d.count(count, rows.length) : d.soFar}</b><small>${allowed.length ? T.list(allowed) : d.choose}</small>${icon("down")}</summary>
      <div class="ok-let-head"><p>${proposal ? d.proposalNote : d.stays}</p>
        ${give.length ? html`<button type="button" class="ok-btn ${count ? "" : "is-primary"}" aria-label=${name + " · " + title} aria-description=${give.map(read => read.purpose).join(". ")}
          ?disabled=${!!busy} @click=${event => press(event, one, give)}>${name}</button>` : nothing}</div>
      ${inGroup(problem, one, proposal) ? leftOf(problem) : nothing}
      <div class="ok-grant-apps">${repeat(apps, app => app.id, program)}</div>
    </details>`;
  }

  function cut(one, several, busy) {
    const asking = cutting === one.id, id = "cut-" + one.id;
    function ask(on) {
      cutting = on ? one.id : null;
      if (!on) lastPress = null;
      redraw();
      document.getElementById(id)?.querySelector("button")?.focus({ preventScroll: true });
    }
    const end = async event => {
      if (twice(event) || busy) return;
      cutting = null;
      await profile.endAgent(one);
      document.querySelector(".ok-profile-agent h2")?.focus();
    };
    return html`<div id=${id} class="ok-cut" ?data-asking=${asking} @keydown=${event => { if (asking && event.key === "Escape") ask(false); }}>
      <p>${asking ? d.ask(one.program) + " " + d.askText : d.beforeCut + (one.verified ? "" : " " + d.unverifiedNote)}</p>
      ${asking ? html`<div><button type="button" class="ok-btn is-primary" ?disabled=${busy} @click=${end}>${d.confirm}</button>
        <button type="button" class="ok-btn" @click=${() => ask(false)}>${d.keep}</button></div>`
        : html`<button type="button" class="ok-btn" aria-label=${d.endOf(one.program, when(one.since))} ?disabled=${busy} @click=${event => { if (!twice(event)) ask(true); }}>${several ? d.end : d.cut}</button>`}
    </div>`;
  }
  function hold() {
    if (!held?.isConnected) return null;
    const before = held.getBoundingClientRect().top;
    return () => { if (held.isConnected) document.scrollingElement.scrollTop += held.getBoundingClientRect().top - before; };
  }
  function section(one, index, state) {
    const { may, connected } = state.agents, several = connected.length > 1, rows = one.reads ?? [], given = rows.filter(row => row.allowed).length;
    // A connection with wider or narrower access still needs its own explanation.
    const usual = may && rows.length && ["read", "write"].includes(one.areas.mcp) && one.areas.context === "read"
      && Object.entries(one.areas).every(([area, level]) => ["mcp", "context"].includes(area) || level === "none");
    // The consent on the connection cannot give the person a permission that their account lacks.
    const writes = state.can.rows?.find(row => row.id === "mcp")?.cells.find(cell => cell.action === "editar")?.scope;
    const summary = () => {
      if (may && one.areas.mcp === "write" && writes !== "yes") {
        if (writes === "no") return readOnly();
        return state.can.kind === "loading" ? nothing : d.unknownAccess;
      }
      return usual ? d.summary : mayDo(one, may);
    };
    const toRead = rows.filter(row => !row.proposal).sort((a, b) => apart(a) - apart(b)), toPrepare = rows.filter(row => row.proposal);
    return html`<section class="ok-lets" data-key=${one.id}>
      <header><h3 tabindex="-1">${d.heading}${several ? " · " + quoted(one.program) : ""}</h3>
        <p>${summary()}</p>
        ${several ? html`<p>${d.since(when(one.since))}. ${one.used === null ? d.never : d.used(when(one.used))}.</p>` : nothing}
        ${one.goesTo ? html`<p>${d.from(one.goesTo)}</p>` : nothing}
        <p class="ok-sr">${one.goesTo ? nothing : d.device} ${one.verified ? nothing : d.unverified}
          ${rows.length ? html`<span>${d.given(given, rows.length)}</span>` : nothing}</p></header>
      ${group(one, index, false, toRead, state)}${group(one, index, true, toPrepare, state)}
      ${cut(one, several, !!state.busy)}
    </section>`;
  }
  return { section, hold };
}
