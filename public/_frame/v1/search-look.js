// OikSys frame v1 · what each thing found by the search looks like, before its words: a piece, its picture; a client, its logo;
// a person, their face; the rest, its icon. It is a drawing beside the name that says the same, so nobody is read it.
import ICONS from "./work-icons.js";
import { el, icon } from "./dom.js";

const initials = (name, most) => name.split(/\s+/).filter(Boolean).slice(0, most).map((word) => [...word][0].toUpperCase()).join("");
const tile = (name) => el("span", { class: "ok-search-tile" }, icon(ICONS[name] ?? ICONS.apps));
/** A picture that cannot be read leaves its place to what there was without it. */
function picture(src, look, instead, on = null) {
  const image = el("img", { src, alt: "", class: look, "data-on": on });
  image.addEventListener("error", () => image.replaceWith(instead()), { once: true });
  return image;
}
function client({ nombre: name, logo, colour }) {
  const letter = () => {
    const node = el("span", { class: "ok-search-letter", text: initials(name, 1) });
    // By its property: the page takes no style that is written in it.
    if (colour) for (const [key, value] of [["background-color", colour.value], ["color", colour.ink]]) node.style.setProperty(key, value);
    return node;
  };
  return logo ? picture(logo.src, "ok-search-logo", letter, logo.on) : letter();
}
function person({ name, photo }) {
  const letters = () => el("span", { class: "ok-search-face", text: initials(name, 2) });
  return photo ? picture(photo, "ok-search-face", letters) : letters();
}

/** @param {{ client?: object, person?: { name: string, photo?: string }, picture?: string, icon?: string }} look  the first one that it has */
export function lookOf(look) {
  const drawn = look.picture ? picture(look.picture, "ok-search-piece", () => tile("piece")) : look.client ? client(look.client) : look.person ? person(look.person) : tile(look.icon);
  return el("span", { class: "ok-search-look", "aria-hidden": "true" }, drawn);
}
