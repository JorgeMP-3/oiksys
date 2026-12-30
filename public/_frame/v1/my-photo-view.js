// OikSys frame v1 · the photo of whoever is in Mi perfil, drawn: their face, large, and what they can do with it (my-photo.js).
import { html, nothing } from "./lib/lit-html.js";
import { face, initialsOf } from "./faces.js";
import T from "./es-photo.js";
import W from "./es-work.js";
import { button, problemLine } from "./work-controls.js";

/** Whoever it is, large, with what can be done with their photo. */
export function photoView({ person, photo }) {
  const chosen = (event) => { const { target } = event, [file] = target.files; target.value = ""; if (file) photo.put(file); };
  return () => {
    const { kind, photo: own, busy, problem, did } = photo.state();
    return html`<section class="ok-me-photo" aria-label=${T.about} aria-busy=${busy ? "true" : nothing}>${face({ ...person, photo: own }, "l")}
      <div><b>${person.name}</b><p class="ok-quiet" role="status">${busy ? T.busy : did ? T.did[did] : kind === "loading" ? "\u00a0" : own ? T.about : T.without}</p>
        ${kind === "down" ? problemLine(T.down, html`<button type="button" @click=${photo.load}>${W.retry}</button>`) : nothing}
        ${problem ? problemLine(T.problems[problem] ?? T.problems.down) : nothing}
        <p class="ok-me-do"><label class="ok-btn ok-file"><input type="file" accept="image/*" class="ok-sr" ?disabled=${busy} @change=${chosen}>${own ? T.another : T.put}</label>${own ? button({ label: T.take, variant: "quiet", disabled: busy, click: photo.take }) : nothing}</p></div></section>`;
  };
}
/** The face of this person in the frame, which the server wrote before. */
export function faceInFrame(person, photo) {
  for (const avatar of document.querySelectorAll(".ok-who .ok-avatar")) avatar.replaceChildren(photo ? Object.assign(document.createElement("img"), { src: photo.src, width: photo.width, height: photo.height, alt: "" }) : initialsOf(person.name));
}
