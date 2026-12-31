// OikSys frame v1 · which words a text is looked for by, for the box of the search, for the portal and for the agent of a person
// (docs/contracts/oiksys-busqueda-v1.md, «The words»). Whoever looks writes a whole question, «¿hasta cuándo puedo pedir vacaciones?»: what says
// nothing by itself does not count, and a plural finds its singular. No DOM here.
import ES from "./es-words.js";

/** Lower case and without accents, so «guias» finds «Guías». */
export const fold = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** As it is read: also without what draws nothing, that would keep a word from being found. */
export const seen = (text) => fold(text.replace(/[\p{Cc}\p{Cf}]/gu, ""));

const [light, ahead, when, whole] = [ES.light, ES.ahead, ES.when, ES.whole].map((words) => new Set(words.split(" ")));
// The signs of a sentence are not of its words. What is only signs is looked for as it is.
const ENDS = /^[¿?¡!.,;:…«»"“”'‘’()]+|[¿?¡!.,;:…«»"“”'‘’()]+$/g;
const bare = (word) => { const own = word.replace(ENDS, ""); return /[\p{L}\p{N}]/u.test(own) ? own : word; };
const partsOf = (text, between = /\s+/) => text.split(between).filter(Boolean).map(bare);
const counting = (words) => words.filter((word) => !light.has(fold(word)));
// It is always the beginning of what was written, three letters or more, so whatever has the plural has it too: «vacaciones», «vacacion»; «paquetes», «paquete».
const singular = (word) => (whole.has(word) ? word : /.(?:[aeiou][bdjlmnrxy]|[eiou]s)es$/.test(word) ? word.slice(0, -2) : /..[^s]s$/.test(word) ? word.slice(0, -1) : word);

/** The words that count, as they were written, folded: those that say something or, with none, all of them. `between`: what parts them. */
export function writtenOf(text, between) {
  const all = partsOf(fold(text), between), some = counting(all);
  return some.length ? some : all;
}
/** The words to look for, each one once. */
export const wordsOf = (text, between) => [...new Set(writtenOf(text, between).map(singular))];
/** How a word may be in what is found: «luz» is also in «luces», and the other way round. */
export const formsOf = (word) => (/..z$/.test(word) ? [word, word.slice(0, -1) + "ce"] : /..ce$/.test(word) ? [word, word.slice(0, -2) + "z"] : [word]);
/** Whether a folded text has that word, whole or in part. */
export const has = (text, word) => formsOf(word).some((form) => text.includes(form));
/**
 * How much something is called as a text says, by its name and the line under it, that says of which client it is: «horario autoescuela» is the «Horario» of Autoescuela Timón.
 * @returns {(name: string, line?: string) => number}  folded. 2: so and nothing else; 1: its name has words of it, and what its name has not is in the line; 0: its name has none, or some are nowhere
 */
export function namesOf(text) {
  const words = wordsOf(text);
  return (name, line = "") => (!words.some((word) => has(name, word)) || !words.every((word) => has(name, word) || has(line, word)) ? 0 : wordsOf(name).every((own) => words.some((word) => has(own, word))) ? 2 : 1);
}
/**
 * How well something answers a text, for the order of what was found: what is called as the text says; what has its words as they were written, in its name
 * and then anywhere; and of the rest, what has them in its name.
 * @returns {(name: string, all?: string) => number}  more is better. Its name, and all that is read of it, folded
 */
export function orderOf(text) {
  const own = fold(text).trim(), written = writtenOf(text), words = wordsOf(text), as = (said) => written.every((word) => said.includes(word));
  return (name, all = name) => (!own ? 0 : name.includes(own) ? 4 : as(name) ? 3 : as(all) ? 2 : words.every((word) => has(name, word)) ? 1 : 0);
}
/**
 * How much of a question something has, for the order of the second look: how many of its words that count and, with as many, how many in its name.
 * @returns {(name: string, all: string) => number}  as in `orderOf`. `all` has the name too
 */
export function shareOf(text) {
  const words = wordsOf(text), many = (said) => words.filter((word) => has(said, word)).length;
  return (name, all) => many(all) * 100 + many(name);
}
/**
 * Of several words that count, the one that says most, as it was written: one of a name of `names`, then any that does not say when,
 * then what comes after an article, that is a thing and not what is done with it, and then the longest. Empty when there is only one, that has been looked for already.
 */
export function mostOf(text, names = []) {
  const parts = partsOf(text), words = counting(parts), known = new Set(names.flatMap((name) => partsOf(fold(name))));
  if (!words.length || wordsOf(text).length < 2) return "";
  const value = (word) => { const own = fold(word); return [known.has(own), !when.has(own), ahead.has(fold(parts[parts.indexOf(word) - 1])), own.length].map(Number); };
  const more = (a, b) => { const at = a.findIndex((it, i) => it !== b[i]); return at >= 0 && a[at] > b[at]; };
  return words.reduce((best, word) => (more(value(word), value(best)) ? word : best));
}
