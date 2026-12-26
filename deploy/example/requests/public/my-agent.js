// «Tu agente»: what one asks one's own agent and what it has done. What it writes is shown as text and nothing else: it may
// have been influenced by what others wrote (docs/contracts/oiksys-requests-my-agent-v1.md).
import { because, button, drafts, empty, html, icon, loading, longMoment, nothing, problemLine, reach, repeat } from "./frame.js";
import { draw, go, hrefOf, state, writeToAgent } from "./store.js";
import { backWords } from "./model.js";
import { quote } from "./view.js";
import { together } from "./words.js";
import T from "./texts.js";

const t = T.agent;
let problem = null;
// Once something has been asked, what the agent says is what one waits for: it takes the place of the form, which opens
// again when it is asked for, here or in the guide.
let writing = new URLSearchParams(location.search).has("escribir");
// The errand that begins the case comes already written. It is not kept as something half written until it is changed, and
// once the case has begun there is none.
let offered = writing;
const written = () => drafts.get("agent") || (offered && state.mine?.example) || "";
const field = () => document.querySelector(".rq-write textarea");
async function submit(event) {
  event.preventDefault();
  const text = written().trim();
  problem = text ? await writeToAgent(text) : "empty";
  if (!problem) write(false);
  draw();
  if (problem) field()?.focus(); else document.querySelector(".rq-turns > li")?.focus({ preventScroll: true });
}
function write(open) {
  writing = open;
  problem = null;
  offered = false;
  if (!open) { drafts.set("agent", ""); history.replaceState(null, "", hrefOf(state.place)); }
  draw();
  if (open) reach(field());
}
const to = (place) => (event) => { event.preventDefault(); go(place); };
/** The saved answers that it has opened and left to its person: from there they see where each comes from, and can ask whether it still holds. */
function left(turn) {
  if (turn.kind !== "errand" || turn.state !== "done" || turn.steps.some((step) => step.action === "ask")) return [];
  const ids = turn.steps.filter((step) => step.action === "search" && step.ok).map((step) => step.request_id);
  return (state.board?.items ?? []).filter((row) => ids.includes(row.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
const running = (turn) => ["waiting", "working"].includes(turn.state);
function steps(turn, shown) {
  return turn.steps.length ? html`<ul class="rq-steps">${turn.steps.filter((step) => step.action !== "search" || !shown.some(({ id }) => id === step.request_id)).map((step) => {
    const words = !step.ok ? t.steps.failed : step.action === "answer" && step.returned ? t.steps.returned : typeof t.steps[step.action] === "function" ? t.steps[step.action](step.count) : t.steps[step.action] ?? t.steps.other;
    return html`<li ?data-failed=${!step.ok}>${icon(step.ok ? "check" : "close")}<span>${words}${step.request_id && step.ok ? html` <a href=${hrefOf({ view: "open", open: step.request_id })} @click=${to({ view: "open", open: step.request_id })}>${t.see}</a>` : nothing}</span></li>`;
  })}</ul>` : nothing;
}
/** While it works, what it does. Once it has said something that goes first, and how it got there, under it. */
const outcome = (turn, rows = left(turn)) => html`${turn.answer ? html`<div class="rq-answer">${quote(turn.answer)}</div>` : nothing}
  ${rows.length ? html`<div class="rq-offer"><p>${t.openIt}</p>${rows.map((row) => { const place = { view: ["open", "waiting"].includes(row.state) ? "open" : "saved", open: row.id }; return html`<a href=${hrefOf(place)} @click=${to(place)}>${together(row.subject)}</a>`; })}</div>` : nothing}
  ${turn.state === "failed" ? problemLine(t.failed[turn.code] ?? t.failed.failed) : nothing}
  ${steps(turn, rows)}
  ${running(turn) ? html`<p class="rq-running" role="status">${t[turn.state]}…</p>` : nothing}`;

export function agentView() {
  const { mine, busy, lost } = state;
  if (!mine) return loading();
  const { agent, acted, quota, turns, accepts, code } = mine;
  if (!agent) return empty(t.none);
  const text = written(), errands = turns.filter((turn) => turn.kind === "errand"), known = new Set(errands.map(({ id }) => id));
  // An errand brings its second part with it, the last one first. What arrived for the area by itself goes apart.
  const alone = turns.filter((turn) => turn.kind !== "errand" && !known.has(turn.errand_id)), cards = [...errands, ...alone].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const shown = writing || !turns.length || Boolean(text || problem);
  const stop = !accepts && code !== "busy" ? agent.state : null, about = agent.state === "account_limit" ? t.accountAbout(backWords(agent.back_at)) : stop && t.stateAbout[stop];
  return html`<div class="rq-agent">
    <header class="rq-agent-top"><span class="rq-mark" data-agent aria-hidden="true">${icon("agent")}</span><div><h2>${agent.name}</h2>
      <p><span class="rq-state" data-state=${agent.state}>${t.states[agent.state]}</span>${agent.program ? html`<span>${agent.program}</span>` : nothing}${quota ? html`<span>${t.quota(quota.errands.remaining, quota.errands.limit)}</span>` : html`<span>${t.quotaUnknown}</span>`}</p></div>
      ${turns.length ? button({ label: shown ? t.cancel : t.open, disabled: !shown && !accepts && code === "busy", click: () => write(!shown) }) : nothing}${acted ? because(null, T.simulated, t.acted) : nothing}</header>
    ${lost ? html`<p class="ok-note" role="status">${t.lost}</p>` : nothing}
    ${!shown ? nothing : html`<form class="ok-fill ok-writes-in rq-write" novalidate @submit=${submit}>
      <label><span>${t.write}</span><textarea rows="3" maxlength="2000" .value=${text} aria-describedby="rq-write-note" @input=${(event) => { offered = false; drafts.set("agent", event.target.value); if (problem) { problem = null; draw(); } }}></textarea></label>
      ${problem ? problemLine(t.problems[problem]) : nothing}
      ${about ? html`<p class="ok-note" role="status">${about}</p>` : nothing}
      <div class="ok-fill-end rq-write-end"><p class="ok-fill-note" id="rq-write-note">${acted ? t.actedShort : t.real}</p>${button({ label: t.send, variant: "primary", type: "submit", disabled: busy || !accepts })}</div>
    </form>`}
    ${!turns.length && mine.example && !text ? html`<div class="rq-offer"><p>${t.offer}</p><button type="button" @click=${() => { offered = true; draw(); document.querySelector(".rq-write textarea")?.focus(); }}>${together(mine.example)}</button></div>` : nothing}
    ${cards.length ? html`<ol class="rq-turns">${repeat(cards, (turn) => turn.id, (turn) => {
      const next = turns.filter((other) => other.kind !== "errand" && other.errand_id === turn.id);
      return html`<li tabindex="-1"><p class="rq-when">${turn.kind === "errand" ? T.you : turn.kind === "open" ? t.alone : t.alsoAnswered} · <time datetime=${turn.created_at}>${longMoment(turn.created_at)}</time></p>
        ${turn.text ? html`<div class="rq-asked">${quote(turn.text)}</div>` : nothing}
        ${next.map((other) => html`<p class="rq-when">${t.later} · <time datetime=${other.created_at}>${longMoment(other.created_at)}</time></p>${outcome(other)}`)}
        ${next.length ? html`<div class="rq-later"><p class="rq-when">${t.before}</p>${outcome(turn)}</div>` : outcome(turn)}</li>`;
    })}</ol>` : nothing}
  </div>`;
}
