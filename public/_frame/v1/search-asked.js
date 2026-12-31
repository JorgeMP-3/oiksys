// OikSys frame v1 · how an application is asked for what somebody looks for (oiksys-work-v1.md, «What an application finds»). The box of the search and the
// portal, when an agent looks for its person, ask with the same words. No DOM here.
import { has, seen, wordsOf } from "./search-words.js";

// How many clients are told to an application in one address.
const CLIENTS = 100;

/**
 * What an application is asked: each word with the clients that are called so, because it does not know their names.
 * @param {Map<string, string>} names  the clients of this person
 * @returns {{ url: string, cut: boolean }}  cut: they were too many, and some were not told
 */
export function askedOf(address, text, names) {
  const asked = new URLSearchParams();
  let left = CLIENTS, cut = false;
  for (const word of wordsOf(seen(text))) {
    const called = [...names].filter(([, name]) => has(seen(name), word)).map(([id]) => id), told = called.slice(0, left);
    left -= told.length;
    cut ||= told.length < called.length;
    asked.append("word", [word, ...told].join(" "));
  }
  return { url: `${address}?${asked}`, cut };
}
