// The same choice for the first connection and for the next one. Only the programs the installation offers.
import { html, nothing } from "./lib/lit-html.js";
import { button } from "./work-controls.js";
import { LINES, serverName } from "./agents-model.js";
import T from "./es-profile.js";

const d = T.agent.door;
export function connections({ profile, about, draw }) {
  // The download is absent from the document until this installation serves the file.
  const guide = about.guides?.find(one => one.href.endsWith("/conectar/plane/"));
  const many = !!(guide || about.claude);
  let choice, program = Object.keys(LINES)[0], copied = false;
  function show(id) {
    choice = id;
    draw();
    const steps = document.querySelector(".ok-connect-steps");
    steps?.focus({ preventScroll: true });
    steps?.scrollIntoView({ block: "nearest" });
  }
  function card(id) {
    const [window, title, aboutIt, label] = d.windows[id];
    return html`<li data-window=${id} ?data-chosen=${choice === id}>
      <span class="ok-window" aria-hidden="true"><i>${window}</i>${id === "terminal" ? html`<code>$ claude</code>` : html`<u></u><u></u><b></b>`}</span>
      <h3>${title}</h3><p>${aboutIt}</p>
      ${id === "chatgpt" ? html`<a class="ok-btn" href=${guide.href + "#chatgpt"}>${label}</a>`
        : id === "claude" ? html`<a class="ok-btn" href=${about.claude} download @click=${() => show(id)}>${label}</a>`
        : button({ label, click: () => show(id) })}
    </li>`;
  }
  function terminal(address) {
    const [name, lineOf] = LINES[program], line = lineOf(serverName(about.company), address);
    const copy = async event => {
      const area = event.currentTarget.closest(".ok-secret").querySelector("code");
      try { await navigator.clipboard.writeText(line); copied = true; }
      catch { copied = false; getSelection()?.selectAllChildren(area); }
      draw();
    };
    return html`<h3>${d.line}</h3><div class="ok-modes" role="group" aria-label=${d.which}>
      ${Object.entries(LINES).map(([id, [text]]) => html`<button type="button" aria-pressed=${String(id === program)}
        @click=${() => { program = id; copied = false; draw(); }}>${text}</button>`)}</div>
      <div class="ok-secret"><code tabindex="0">${line}</code>${button({ label: copied ? d.copied : d.copy, click: copy })}</div>
      <ol>${[d.paste(name), ...d.steps].map(text => html`<li>${text}</li>`)}</ol>`;
  }
  return {
    title: many ? d.select : d.start,
    view(address, problem, another) {
      return html`<div class="ok-connect">
        ${another ? html`<h3>${many ? d.other : d.start}</h3>` : nothing}
        <p class="ok-connect-there">${d.desktop}</p>
        <ul class="ok-program-choice" ?data-single=${!many}>${about.claude ? card("claude") : nothing}${guide ? card("chatgpt") : nothing}${card("terminal")}</ul>
        ${many && !choice ? nothing : html`<section class="ok-connect-steps" tabindex="-1" aria-live="polite">
          ${choice === "claude" ? html`<h3>${d.install}</h3>
            <ol>${d.gestures.map(([title, detail]) => html`<li><b>${title}</b><small>${detail}</small></li>`)}</ol>
            <a class="ok-btn" href=${about.claude} download>${d.again}</a>` : terminal(address)}
          ${button({ label: d.check, variant: "primary", click: () => profile.readAgents({ asked: true }) })}
          <p role="status" class="ok-quiet">${problem?.action === "look" ? d.notYet : nothing}</p>
        </section>`}
      </div>`;
    },
  };
}
