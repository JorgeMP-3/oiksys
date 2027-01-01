// Somebody of the company, by the name that a person says. The names that look alike are never told apart by guessing: a name
// chooses nobody when somebody else could be read in its place.
import { sameLook } from "./same-look.mjs";
import { tidy } from "../public/_frame/v1/company-model.js";

const letters = value => value.replace(/[^\p{L}]/gu, "");
const scripts = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u];
/** Whether a name has only what a name has, and nothing that is not seen nor two alphabets in one. */
function usableName(value) {
  if (!/^[\p{L}\p{M} .’'-]+$/u.test(value) || /\p{Default_Ignorable_Code_Point}/u.test(value)) return false;
  const chars = [...letters(value)];
  return chars.length > 0 && !scripts.some(script => chars.some(c => script.test(c)) && !chars.every(c => script.test(c)));
}
/** Common Cyrillic and Greek lookalikes of Latin letters are the same here, also when the unsafe spelling is on the other person's record. */
const nameKey = value => sameLook(tidy(value));

const said = value => tidy(value).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** How many of the eligible colleagues share a usable name with another eligible colleague. */
export function sharingName(names) {
  const groups = Map.groupBy(names.filter(name => name && usableName(name)), said);
  return [...groups.values()].reduce((total, group) => total + (group.length > 1 ? group.length : 0), 0);
}
/**
 * The only one of `people` who is called like that, or null: `{ id, name }`. Accents and capitals do not matter, and whole words of a name are
 * enough when they are of one person alone, because whoever decides reads the whole name before saying yes.
 */
export function personCalled(people, given) {
  if (!usableName(given)) return null;
  const named = people.filter(one => one.name), asked = said(given), whole = named.filter(one => said(one.name) === asked);
  const found = whole.length || asked.length < 3 ? whole : named.filter(one => ` ${said(one.name)} `.includes(` ${asked} `)), [one] = found;
  return found.length === 1 && usableName(one.name) && !named.some(other => other !== one && nameKey(other.name) === nameKey(one.name)) ? one : null;
}
