// OikSys frame v1 · what nobody has written yet of a client, among the few things that are worth knowing of any (oiksys.proposed-texts.v1). The
// server says it to the page and to the agents with this same list. No DOM here (tests/proposed-texts.test.mjs).
//
// It is read in the words, and nobody marks a text as being of a topic: one that was written by hand counts as one that an agent proposed. It
// errs by silence: a text that names the thing hides that it is missing, and what is written with none of these words is said to be missing.
import TOPICS, { COMPANY } from "./es-known-topics.js";

export const TITLES = new Map(TOPICS.map(({ id, title }) => [id, title]));

/** Whether a client is the company itself. Nobody approves there, pays or is called, so nothing of that is missing. Only its name says it: the registry has no mark. */
export const isCompany = (name) => name === COMPANY;

/**
 * @param {{ title: string, text: string }[]} texts  what is written of the client
 * @param {boolean} contacts  whether its card says who to talk to there
 * @returns {string[]} the topics that nobody has written about
 */
export function missingOf(texts, contacts = false) {
  const all = texts.map(({ title, text }) => `${title}\n${text}`.normalize("NFC").toLowerCase());
  return TOPICS.filter(({ id, words }) => !(id === "contact" && contacts) && !all.some((one) => words.test(one))).map(({ id }) => id);
}
