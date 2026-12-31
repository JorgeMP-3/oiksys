// OikSys frame v1 · beside the words that somebody corrects, before their yes (docs/contracts/oiksys-unsent-v1.md): that they are theirs and no longer the ones
// of their agent, with the way back, and that they could not be kept. What it is, whoever has them says (proposals-model.js, requests-send.js, talk.js).
import { html, nothing } from "./lib/lit-html.js";
import { problemLine } from "./work-controls.js";
import Y from "./es-unsent.js";

/** That the server does not have them, and the way to ask it once more. */
export const unkept = (failed, keep) => (failed ? problemLine(Y.failed, html`<button type="button" @click=${keep}>${Y.keep}</button>`) : nothing);
/**
 * It is always there, also empty, so that whoever hears the page is told when it changes.
 * @param {{ mine: boolean, back?: boolean }} what  `mine`: they are of this person. `back`: they have gone back to the ones of the agent, and theirs are at hand
 * @param {{ restore: () => void, again?: () => void }} does
 */
export function yours({ mine, back = false }, { restore, again }, disabled = false) {
  const line = (text, label, click) => html`<span>${text}</span><button type="button" ?disabled=${disabled} @click=${click}>${label}</button>`;
  return html`<div class="ok-yours" role="status">${mine ? line(Y.mine, Y.restore, restore) : back ? line(Y.theirs, Y.again, again) : nothing}</div>`;
}
/** Over the first box of a change: its name, `label`, that is of the box `id`, and whose the words are. In sight before the yes also when they are long. */
export const headOf = (label, id, list, changes, disabled) => {
  const whose = changes.whose(list);
  return html`<div class="ok-field-top"><label for=${id}>${label}</label>${yours(whose, { restore: () => changes.restore(list), again: () => changes.mineAgain(list) }, disabled)}</div>${unkept(whose.failed, () => changes.keep(list))}`;
};
