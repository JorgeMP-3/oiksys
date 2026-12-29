// OikSys frame v1 · what a company changes by itself: its name, its logo, its word for a client and the menu of each role,
// and what is right. The page and the server check the same with this file. No DOM and no requests
// (docs/contracts/oiksys-company-v1.md, tests/company-model.test.mjs).

/** What the menu shows on each device: the first ones on the phone's bar, some more on the computer, the rest in «Todo». */
export const IN_TABS = 4, IN_MENU = 6;
export const NAME_MAX = 60, WORD_MAX = 40;

// ── The name ──
// It goes as it is into pages, data and scripts, so nothing that means something there is accepted. An «&» goes by itself, as
// in «Pérez & Hijos», so that it never begins an HTML entity. A letter that is not seen would leave a company without a name.
// The installer and the connector have the same rule (deploy/server/oiksys, mcp/plane_mcp/installation.py).
const NAME = /^(?!.*\p{Default_Ignorable_Code_Point})[\p{L}\p{N}](?:[\p{L}\p{N} .,·’()-]|&(?= ))*$/u;
/** What a person writes: each letter with its accent in one, the apostrophe of a text («L’Olivera»), single spaces and none around. */
export const tidy = (text) => String(text ?? "").normalize("NFC").replaceAll("'", "’").replace(/\s+/gu, " ").trim();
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
/**
 * Somebody saved while another person was changing it. What only one of them touched is kept from both, and `both` says the
 * parts where each one wrote something: there the one that has not been saved stays, and the person has to read it.
 */
export function joined(base, mine, theirs) {
  const own = changedParts(base, mine), other = changedParts(base, theirs), clash = (part) => own.includes(part) && other.includes(part) && changedParts(mine, theirs).includes(part);
  const menus = Object.fromEntries(Object.entries(theirs.menus).map(([role, menu]) => [role, same(mine.menus[role] ?? null, base.menus[role] ?? null) ? menu : mine.menus[role]]));
  const sameRole = Object.keys(theirs.menus).some((role) => ![mine, theirs].some((one) => same(one.menus[role] ?? null, base.menus[role] ?? null)) && !same(mine.menus[role], theirs.menus[role]));
  return { company: { ...theirs, ...Object.fromEntries(["name", "logo", "noun"].filter((part) => own.includes(part)).map((part) => [part, mine[part]])), menus },
    both: ["name", "logo", "noun", "menus"].filter((part) => (part === "menus" ? sameRole : clash(part))) };
}
/**
 * The menu of a role: what is in it, in its order, and what is left for «Menú completo». An entry that is not there today
 * (an application that is off) keeps its place in what is saved, and is not drawn.
 */
export function placesOf(menu, entries) {
  const known = new Map(entries.map((entry) => [entry.id, entry])), chosen = (menu ?? entries.map((entry) => entry.id)).filter((id) => known.has(id));
  return { chosen: chosen.map((id) => known.get(id)), rest: entries.filter((entry) => !chosen.includes(entry.id)), away: (menu ?? []).filter((id) => !known.has(id)) };
}
/** The first thing that is not right, as { part, problem }, or null. */
export function problemOf({ name, noun }) {
  const [wrong, word] = [nameProblem(tidy(name)), nounProblem(noun)];
  return wrong ? { part: "name", problem: wrong } : word ? { part: "noun", problem: word } : null;
}
