// The person decides on the exact prepared change. Only the decision and the proposal id travel back.
import { html } from "./lib/lit-html.js";
import { button, closeButton, facts, icon } from "./work-controls.js";
import { momentOf } from "./clients-context.js";
import T from "./es-work.js";

function outcome(answer, decision, receiver) {
  if (answer?.status === 409 && answer.body?.error?.code === "program_off") return "proposalOff";
  if (answer?.status === 404) return "proposalGone";
  const { result, reason } = answer?.status === 200 && answer.body || {};
  if (decision === "discard") return result === "discarded" ? "proposalDiscarded" : "discardUnknown";
  if (result === "done") return receiver ? "proposalHanded" : "proposalDone";
  if (result === "refused" && reason === "shared") return "proposalShared";
  if (result === "refused" && reason === "cannot_receive") return "proposalCannotReceive";
  if (result === "refused") return reason === "changed" ? "proposalChanged" : "proposalRefused";
  return "proposalUnknown";
}

export function proposalView({ home, send, draw, timeZone, close }) {
  const busy = new Set(), t = T.proposal;
  async function decide({ key, id, proposal }, decision) {
    if (busy.has(id)) return;
    busy.add(id);
    draw();
    try {
      const answer = await send("/api/bff/v1/task-proposals", { id, decision }).catch(() => null);
      // Read both lists back, including after a lost response. Never repeat an approval.
      await Promise.all([home.finished(key, outcome(answer, decision, proposal.receiver)), decision === "approve" && home.load("app:plane-tasks")]);
    } finally { busy.delete(id); draw(); }
  }
  function panel(row) {
    const { program, revision, state, receiver } = row.proposal, disabled = busy.has(row.id);
    return html`<article class="ok-panel is-request" aria-labelledby="ok-panel-title" @keydown=${event => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1"><bdi>${row.title}</bdi></h2>
      ${facts([[T.home.facts.client, row.client.name], [t.by, t.program(program, momentOf(row.at, Date.now(), timeZone))],
        [t.revision, momentOf(revision, Date.now(), timeZone)], [t.change, receiver ? t.to(receiver) : t.from(state)]])}
      <p class="ok-panel-text">${row.proposal.disabled ? t.disabled : receiver ? t.handoverNote : t.note}</p>
      <div class="ok-known-do">
        ${button({ label: disabled ? t.busy : receiver ? t.assign : t.approve, variant: "primary", disabled: disabled || row.proposal.disabled, click: () => decide(row, "approve") })}
        ${button({ label: t.discard, variant: "quiet", disabled, click: () => decide(row, "discard") })}
      </div>
    </article>`;
  }
  return { panel, follow() {} };
}
