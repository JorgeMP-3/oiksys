// OikSys frame v1 · the two forms of the card of a client, drawn: its logo, colour and line, and one person to talk to there. What is
// written and what became of it is decided before (client-card.js).
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-client.js";
import W from "./es-work.js";
import { readLogo } from "./company-logo.js";
import { colourOf, colours, MOST } from "./client-card-model.js";
import { logo } from "./faces.js";
import { dialog } from "./requests-view.js";
import { button, problemLine } from "./work-controls.js";

const c = T.card, k = T.contact;

/** @param {{ card: ReturnType<typeof import("./client-card.js").createCard>, nameOf: (client: string) => string }} o */
export function cardView({ card, nameOf }) {
  const bad = (own, field) => (own.problem?.kind === "field" && own.problem.field === field ? "true" : nothing);
  function why({ kind, problem }) {
    if (!problem) return nothing;
    const words = problem.kind === "field" ? T[kind].problems[problem.field] : problem.kind === "changed" ? T.problems.changed(problem.who) : T.problems[problem.kind] ?? T.problems.down;
    return html`<div data-ok-said tabindex="-1">${problemLine(words, nothing, "ok-said")}</div>`;
  }
  const field = (own, name, o = {}) => html`<label><span>${T[own.kind][name]}</span><input type=${o.type ?? "text"} inputmode=${o.mode ?? nothing} maxlength=${MOST[name]} autocomplete="off" ?autofocus=${o.first} ?readonly=${own.saving} .value=${own.fields[name]} placeholder=${o.example ?? nothing}
    aria-invalid=${bad(own, name)} aria-describedby=${own.problem ? "ok-said" : nothing} @input=${(event) => card.type({ [name]: event.target.value })}></label>`;
  const end = (own, shut, more = nothing) => html`${why(own)}<div class="ok-ask-end">${more}${button({ label: W.close, click: shut })}${button({ label: own.saving ? T[own.kind].saving : own.problem?.kind === "changed" ? T[own.kind].mine : T[own.kind].save, type: "submit", variant: "primary", disabled: own.saving })}</div>`;
  const form = (own, body) => html`<form class="ok-fill ok-card-form" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); card.save(); }}>${body}</form>`;

  async function chosen(event) {
    const { target } = event, [file] = target.files;
    target.value = "";
    if (file) try { card.choose(await readLogo(file)); } catch ({ kind }) { card.say({ kind: "field", field: T.card.problems[kind] ? kind : "type" }); }
  }
  function look(own, shut) {
    const drawn = own.newLogo === undefined ? own.logo : own.newLogo && { ...own.newLogo, src: "data:image/png;base64," + own.newLogo.png }, value = colourOf(own.fields.colour.trim()), shown = { name: nameOf(own.client), logo: drawn, colour: value ? colours(value) : null };
    return form(own, html`<div class="ok-card-logo">${logo(shown, "l")}<div>
        <label class="ok-btn ok-file"><input type="file" accept="image/*" class="ok-sr" ?disabled=${own.saving} @change=${chosen}>${drawn ? c.another : c.choose}</label>
        ${drawn ? button({ label: c.takeLogo, variant: "quiet", disabled: own.saving, click: () => card.choose(null) }) : html`<p class="ok-quiet">${c.without}</p>`}</div></div>
      ${field(own, "line", { example: c.lineExample, first: true })}
      <div class="ok-card-colour"><label><span>${c.colour}</span><input type="color" ?disabled=${own.saving} .value=${value ?? "#5f6472"} ?data-none=${!value} @input=${(event) => card.type({ colour: event.target.value })}></label>
        ${value ? button({ label: c.takeColour, variant: "quiet", disabled: own.saving, click: () => card.type({ colour: "" }) }) : html`<span class="ok-quiet">${c.noColour}</span>`}</div>
      ${end(own, shut)}`);
  }
  function person(own, shut) {
    const there = card.contacts(own.client).find(({ id }) => id === own.id);
    return form(own, html`${field(own, "name", { first: true })}${field(own, "role", { example: k.roleExample })}${field(own, "phone", { type: "tel" })}${field(own, "email", { type: "email" })}
      <p class="ok-quiet">${k.outside}</p>
      ${end(own, shut, there ? html`<span class="ok-ask-far">${button({ label: k.remove, variant: "quiet", disabled: own.saving || !card.can(), click: () => { card.remove(own.client, there); } })}</span>` : nothing)}`);
  }
  const titleOf = (own) => (own.kind === "card" ? c.title(nameOf(own.client)) : own.version ? k.edit(own.was.name) : k.new(nameOf(own.client)));
  return { follow: dialog({ form: () => card.form()?.inline ? null : card.form(), title: titleOf, fields: (own, shut) => (own.kind === "card" ? look(own, shut) : person(own, shut)), closed: card.close }) };
}
