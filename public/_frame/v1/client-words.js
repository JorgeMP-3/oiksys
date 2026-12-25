// The same catalogue on the server and in the browser. The build supplies only the three public fields.
import { CLIENT_NOUN } from "../../../src/installation.mjs";

const feminine = {
  el: "la", al: "a la", del: "de la", un: "una", algún: "alguna", ningún: "ninguna",
  este: "esta", ese: "esa", aquel: "aquella", otro: "otra", nuevo: "nueva", primer: "primera",
  los: "las", unos: "unas", algunos: "algunas", estos: "estas", esos: "esas", otros: "otras", nuevos: "nuevas",
  "todos los": "todas las", "ninguno de tus": "ninguna de tus",
};
const wordGroup = (names, articles = feminine, ending = "o") => new RegExp(`(?<![\\p{L}\\p{N}_/?#])(?:(${Object.keys(articles).join("|")}) )?(${names})(?: ((?:archivad|activ|cread|invitad|nuev|seleccionad|asignad|eliminad|registrad)${ending}s?))?(?![\\p{L}\\p{N}_/=])`, "giu");
const group = wordGroup("clientes?");
function like(original, word) {
  if (original === original.toUpperCase()) return word.toUpperCase();
  return original[0] === original[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}

// In the example a preview can replace even the noun the installation was built with.
// Recover only complete words of interface copy, before inserting any person's data.
export function originalCopy(noun) {
  if (!noun) return text => text;
  const masculine = Object.fromEntries(Object.entries(feminine).map(([m, f]) => [f, m]));
  // Installation nouns have already been validated as plain words separated by spaces or hyphens.
  const words = [noun.plural, noun.singular].join("|");
  const pattern = noun.gender === "f" ? wordGroup(words, masculine, "a") : wordGroup(words);
  return text => text.replace(pattern, (_, before, name, after) => {
    const start = before && noun.gender === "f" ? like(before, masculine[before.toLowerCase()]) : before;
    const end = after && noun.gender === "f" ? like(after, after.toLowerCase().replace(/a(s?)$/, "o$1")) : after;
    return [start, like(name, name.toLowerCase() === noun.plural ? "clientes" : "cliente"), end].filter(Boolean).join(" ");
  });
}

// Only interface literals go through this function. Never run it on a document, identifier or user input.
export function clientText(text, noun = CLIENT_NOUN) {
  if (!noun || !/cliente/i.test(text)) return text;
  const female = noun.gender === "f";
  return text.replace(group, (_, before, name, after) => {
    const start = before && female ? like(before, feminine[before.toLowerCase()]) : before;
    const end = after && female ? like(after, after.toLowerCase().replace(/o(s?)$/, "a$1")) : after;
    return [start, like(name, /s$/i.test(name) ? noun.plural : noun.singular), end].filter(Boolean).join(" ");
  });
}

// Keys, functions, technical paths and interpolated values keep their original meaning. Use the tag for a
// template with a noun, and agree for a pronoun referring to it in another sentence.
export const phrase = (parts, ...values) => parts.map((part, i) => clientText(part) + (i < values.length ? values[i] : "")).join("");
export const agree = (m, f) => CLIENT_NOUN?.gender === "f" ? f : m;

export function catalogue(value, noun = CLIENT_NOUN) {
  if (!noun) return value;
  if (typeof value === "string") return clientText(value, noun);
  if (Array.isArray(value)) return value.map(item => catalogue(item, noun));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, catalogue(item, noun)]));
  return value;
}
