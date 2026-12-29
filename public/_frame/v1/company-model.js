// OikSys frame v1 · what a company changes by itself: its name, its logo, its word for a client and the menu of each role,
// and what is right. The page and the server check the same with this file. No DOM and no requests
// (docs/contracts/oiksys-company-v1.md, tests/company-model.test.mjs).

/** What the menu shows on each device: the first ones on the phone's bar, some more on the computer, the rest in «Todo». */
export const IN_TABS = 4, IN_MENU = 6;
export const NAME_MAX = 60, WORD_MAX = 40;

// ── The name ──
// It goes as it is into pages, data and scripts, so nothing that means something there is accepted. An «&» goes by itself, as
// in «Pérez & Hijos», so that it never begins an HTML entity.
const NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} .,·-]|&(?= ))*$/u;
/** What a person writes, with single spaces and none around. */
export const tidy = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
export const nameProblem = (name) => (!name ? "missing" : [...name].length > NAME_MAX ? "long" : NAME.test(name) ? null : "invalid");

// ── The word ──
const WORD = /^\p{Ll}+(?:[ -]\p{Ll}+)*$/u;
const wordProblem = (word) => (!word ? "missing" : word.length <= WORD_MAX && WORD.test(word) ? null : "invalid");
/** The plural a Spanish speaker would write. It is only the first proposal: the person can correct it. */
function many(word) {
  if (/[aeiouáéó]$/u.test(word)) return word + "s";
  if (/[íú]$/u.test(word)) return word + "es";
  if (/z$/u.test(word)) return word.slice(0, -1) + "ces";
  const last = /^(.*)([áéíóú])([ns])$/u.exec(word);
  if (last) return last[1] + "aeiou"["áéíóú".indexOf(last[2])] + last[3] + "es";
  const early = /^(.*)([aeiou])([^aeiouáéíóú]+)en$/u.exec(word);
  if (early && !/[áéíóú]/u.test(word)) return early[1] + "áéíóú"["aeiou".indexOf(early[2])] + early[3] + "enes";
  if (/[sx]$/u.test(word) && /[aeiou].*[aeiou]/u.test(word)) return word;
  return word + "es";
}
const FEMININE = new Set(["orden", "nave", "clase", "calle", "imagen", "red", "serie", "sede", "ley", "res", "flor", "piel", "llave", "madre"]);
const MASCULINE = new Set(["día", "mapa", "problema", "tema", "programa", "sistema", "plan", "camión", "avión", "césped"]);
/** What is asked of a company, from what it writes first: how it is said of several, and whether it is «la» or «el». */
export function nounOf(singular) {
  const [head, ...rest] = singular.split(/(?= de )/u), words = head.split(" "), first = words[0] ?? "";
  const gender = MASCULINE.has(first) ? "m" : FEMININE.has(first) || /(?:a|[cs]ión|[dt]ad|tud|umbre)$/u.test(first) ? "f" : "m";
  return { singular, plural: words.map((word) => (word ? many(word) : word)).join(" ") + rest.join(""), gender };
}
export const nounProblem = (noun) => (noun == null ? null : wordProblem(noun.singular) ?? wordProblem(noun.plural) ?? (["m", "f"].includes(noun.gender) ? null : "invalid"));

// ── The logo ──
/** What the server takes: a PNG that the browser has drawn again (company-logo.js). */
export const LOGO = { width: 640, height: 320, bytes: 300_000 };

// ── All of it ──
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** What has changed between two companies, as the names of the parts. */
export const changedParts = (a, b) => [["name", (one) => one.name], ["logo", (one) => one.logo?.id ?? null], ["noun", (one) => one.noun],
  ["menus", (one) => Object.keys(a.menus).map((role) => one.menus[role] ?? null)]].filter(([, of]) => !same(of(a), of(b))).map(([part]) => part);
/** The first thing that is not right, as { part, problem }, or null. */
export function problemOf({ name, noun }) {
  const [wrong, word] = [nameProblem(name), nounProblem(noun)];
  return wrong ? { part: "name", problem: wrong } : word ? { part: "noun", problem: word } : null;
}
