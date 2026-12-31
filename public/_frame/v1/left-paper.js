// OikSys frame v1 · the paper of what an agent left in Inicio: where it is, what was written there, and who left it (docs/contracts/oiksys-left-waiting-v1.md).
import { html, nothing } from "./lib/lit-html.js";
import { agentFace } from "./faces.js";
import { icon } from "./work-controls.js";
import L from "./es-left.js";

/** @param {{ left: object, icon: string }} row @param {object} me  whose agent it is */
export const leftPaper = ({ left, icon: sign }, me) => html`<div class="ok-lead-paper"><div class="ok-panel ok-left">
  <p class="ok-left-place">${icon(sign)}<span><b>${left.mail ? left.subject || L.noSubject : left.place || left.app}</b><small>${left.mail ? L.mail(left.place) : L.channel(left.app)}</small></span></p>
  ${left.quote ? html`<blockquote ?data-long=${left.quote.length > 120}><q>${left.quote}</q></blockquote>` : nothing}
  ${left.address ? html`<p class="ok-left-from"><small>${[L.from(left.address), left.check].filter(Boolean).join(" · ")}</small></p>` : nothing}
  <p class="ok-left-by">${agentFace(me, "m")}<span>${L.by(left.program)}<small>${L.alone}</small></span></p>
</div></div>`;
