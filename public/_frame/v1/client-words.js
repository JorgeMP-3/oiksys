// The same catalogue on the server and in the browser. The build supplies only the three public fields and the name of the
// company, that goes in once the word is in its place: what the company writes is never read here.
import { CLIENT_NOUN, companyText } from "../../../src/installation.mjs";

const feminine = {
  el: "la", al: "a la", del: "de la", un: "una", algún: "alguna", ningún: "ninguna",
  este: "esta", ese: "esa", aquel: "aquella", otro: "otra", nuevo: "nueva", primer: "primera",
  los: "las", unos: "unas", algunos: "algunas", estos: "estas", esos: "esas", otros: "otras", nuevos: "nuevas",
  "todos los": "todas las", "ninguno de tus": "ninguna de tus",
};
// Nothing inside an address: neither «cliente.example», nor «correo@cliente.example», nor a path.
const group = new RegExp(`(?<![\\p{L}\\p{N}_/?#@.-])(?:([yo]) (?=cliente)|(${Object.keys(feminine).join("|")}) )?(clientes?)(?: ((?:archivad|activ|cread|invitad|nuev|elegid|seleccionad|asignad|eliminad|registrad)os?))?(?![\\p{L}\\p{N}_/=@-]|\\.[\\p{L}\\p{N}])`, "giu");
// «El aula», «del aula» and «ningún aula», but «la academia», «esta aula» and «las aulas».
const KEPT = ["el", "al", "del", "un", "algún", "ningún"];
/** Whether a word begins with an «a» that is said stronger than the rest. */
function stressedA(noun) {
  const [word] = noun.split(/[ -]/), syllables = word.match(/[iuü]?[aeo][iuy]?|[iuü]+/g)?.length;
  if (/[áéíóú]/.test(word)) return /^h?á/.test(word);
  return /^h?a/.test(word) && syllables === (/[aeions]$/.test(word) ? 2 : 1);
}
/** «Trabajo e inquilinos», «obras u oficinas». */
const joined = (link, word) => (link.toLowerCase() === "y" ? (/^h?[ií](?![aeo])/.test(word) ? "e" : "y") : /^h?[oó]/.test(word) ? "u" : "o");
function like(original, word) {
  if (original === original.toUpperCase()) return word.toUpperCase();
  return original[0] === original[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}

// Only interface literals go through this function. Never run it on a document, identifier or user input.
export function clientText(text, noun = CLIENT_NOUN) {
  if (!noun || !/cliente/i.test(text)) return text;
  const female = noun.gender === "f", strong = female && stressedA(noun.singular);
  return text.replace(group, (_, link, before, name, after) => {
    const word = /s$/i.test(name) ? noun.plural : noun.singular;
    const start = link ? like(link, joined(link, word)) : before && female && !(strong && KEPT.includes(before.toLowerCase())) ? like(before, feminine[before.toLowerCase()]) : before;
    const end = after && female ? like(after, after.toLowerCase().replace(/o(s?)$/, "a$1")) : after;
    return [start, like(name, word), end].filter(Boolean).join(" ");
  });
}

// Keys, functions, technical paths and interpolated values keep their original meaning. Use the tag for a
// template with a noun, and agree for a pronoun referring to it in another sentence.
export const phrase = (parts, ...values) => parts.map((part, i) => clientText(part) + (i < values.length ? values[i] : "")).join("");
export const agree = (m, f, noun = CLIENT_NOUN) => noun?.gender === "f" ? f : m;
// «Cliente» is sometimes a person from outside who signs in, and the company's word is for what is in its list: a work
// does not sign in. With a word of its own, a company reads there who that person is.
export const invited = (client, person, noun = CLIENT_NOUN) => noun ? person : client;

export function catalogue(value, noun = CLIENT_NOUN) {
  if (!noun) return value;
  if (typeof value === "string") return companyText(clientText(value, noun));
  if (Array.isArray(value)) return value.map(item => catalogue(item, noun));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, catalogue(item, noun)]));
  return value;
}
