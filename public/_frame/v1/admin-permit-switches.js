// The same switches in «Personas» and «Puestos». The caller decides what a switch writes and how the scope is described.
import { html, nothing } from "./lib/lit-html.js";

export function permitSwitches({ lines, label, flip, busy, disabled, asks, hint, footer }) {
  return html`<div class="adp-switches">${lines.map((line, i) => html`<div>
    <button type="button" role="switch" class="adp-switch" aria-checked=${String(line.on)} aria-busy=${busy ? "true" : nothing}
      aria-haspopup=${asks?.(line) ? "dialog" : nothing} ?disabled=${disabled?.(line)} @click=${event => { if (!busy && event.detail < 2) flip(line); }}>
      <span><b>${label(line)}</b></span><i aria-hidden="true"></i>
    </button>${hint?.(line, i)}
  </div>`)}${footer}</div>`;
}
