// OikSys frame v1 · the panels of a tool that has been handed in, in Inicio: for whoever administers, what it is and what they do
// with it; for whoever made it, why it was returned and the next step (handed-in-home.js).
import { html, nothing } from "./lib/lit-html.js";
import { alerts, attribution, forWhom, readsOf } from "./handed-in.js";
import { ask, askEnd, button, closeButton, facts, icon, linkButton, problemLine } from "./work-controls.js";
import { momentOf } from "./clients-context.js";
import T from "./es-handed-in.js";

const t = T.turn, quiet = (text) => html`<p class="ok-quiet">${text}</p>`;

/** @param {{ handed: ReturnType<typeof import("./handed-in-home.js").createHanded>, timeZone?: string, close: () => void }} o */
export function handedView({ handed, timeZone, close }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone);
  let front = null, form = null;
  const shell = (row, content) => html`<article class="ok-panel is-request" data-of=${row.id} aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
    <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
    <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${row.title}</h2>${content}</article>`;

  function returning(tool) {
    const id = tool.digest;
    let reason = "";
    // Who will read it may have changed since the question was opened: it always says who it is now.
    const now = () => (front?.digest === id ? front : tool), reader = () => (now().reader?.state === "one" ? t.returning.one(now().reader.name) : t.returning[now().reader?.state] ?? t.returning.nobody);
    async function send(event) {
      event.preventDefault();
      reason = event.target.elements.reason.value.trim();
      if (!reason) { handed.amend(tool, T.failed.invalid_reason); return event.target.elements.reason.focus(); }
      if (await handed.giveBack(now(), reason)) box.close();
    }
    handed.amend(tool, null);
    const box = ask({ title: t.returning.title(tool.title), closed: () => { form = null; handed.amend(tool, null); }, body: (shut) => {
      const { busy, problem } = handed.state(id);
      return html`<form class="ok-fill" novalidate @submit=${send}>
        <label><span>${t.returning.label}</span><textarea name="reason" rows="5" maxlength="1000" autofocus ?readonly=${Boolean(busy)} aria-invalid=${problem ? "true" : nothing} @input=${() => handed.state(id).problem && handed.amend(tool, null)}></textarea></label>
        ${quiet(reader())}
        ${problem ? problemLine(problem) : nothing}
        ${askEnd(shut, button({ label: busy ? t.returning.sending : t.returning.send, type: "submit", variant: "primary", disabled: Boolean(busy) }))}
      </form>`;
    } });
    form = box;
  }

  function arrived(row) {
    const { tool } = row, { busy, problem } = handed.state(tool.digest), said = alerts(tool), reads = readsOf(tool), one = tool.state === "update" ? T.update(tool.version) : T.publish(tool.everybody, tool.roles.map((role) => role.label));
    front = tool;
    return shell(row, html`
      <p class="ok-panel-text">${tool.text}</p>
      ${facts([[t.facts.whom, forWhom(tool)], [t.facts.reads, reads.length ? T.things(reads) : t.nothing], [t.facts.owner, `${tool.owner}, ${t.proves}`], [t.facts.version, t.version(tool.version, tool.published?.version)]])}
      ${attribution(tool).map(quiet)}
      ${said.map((text) => html`<p class="ok-note">${text}</p>`)}
      <section class="ok-block-of"><h3>${t.try}</h3>${quiet(t.invented(Object.values(T.invented)))}<div class="ok-known-do">
        ${Object.entries(T.invented).map(([alias, name]) => linkButton({ label: t.tryAs(name), href: `${tool.open}?como=${alias}&desde=inicio` }))}
        ${linkButton({ label: t.tryMine, href: tool.open + "?desde=inicio" })}</div></section>
      ${problem && !form ? problemLine(problem) : nothing}
      <div class="ok-panel-do">
        ${button({ label: busy === "publishing" ? T.publishing : one, variant: "primary", disabled: Boolean(busy), click: () => handed.publish(tool) })}
        ${button({ label: T.back, disabled: Boolean(busy), click: () => returning(tool) })}
      </div>`);
  }
  function returned(row) {
    const { version, by } = row.returned, who = by ?? t.back.somebody, said = t.back.why(who[0].toUpperCase() + who.slice(1), version, when(row.at));
    return shell(row, html`${quiet(said)}<blockquote class="ok-said-text">${row.returned.reason}</blockquote><p class="ok-panel-text">${t.back.next}</p>`);
  }
  return { panel: (row) => (row.returned ? returned(row) : arrived(row)), follow: () => { form?.draw(); } };
}
