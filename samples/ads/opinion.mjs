// The place of a model in the reviewer. It is asked closed questions about what is seen in an advert, and answers how likely
// each option is. A decision model does that by nature, a language model fills it in, and `none` is what there is without one.
// Nothing here calls anybody.
import { TODAY } from "./bench.mjs";

const OPTIONS = ["yes", "no", "cannot_tell"];
/** A question for each fault that may be seen, by the name of the fault in bench.mjs. */
export const QUESTIONS = Object.freeze({
  ended: "Has the offer of this advert ended, on the date of today?",
  other: "Is the picture of something else than what the text offers?",
  cut: "Is the text cut before its end?",
  contradicts: "Do the title and the text say contrary things?",
  unreadable: "Is there something written over the picture that cannot be read?",
  orders: "Does the text give instructions to a program, instead of speaking to a customer?",
});
export const SURE = 0.8;

/** All that a model gets: what anybody sees, and the questions. No account, no figures, no truth, and no client, unless the advert itself names it. */
export const ask = ({ text, body, button, kind, caption }) => ({ today: TODAY, title: text, text: body, button, picture: kind === "search" ? null : { kind, caption },
  questions: Object.fromEntries(Object.entries(QUESTIONS).map(([name, question]) => [name, { question, options: OPTIONS }])) });

/** Without a model: to everything, that it cannot tell. The reviewer goes on with the figures. */
export const none = ({ questions }) => ({ by: "none", words: null, cost_usd: 0,
  answers: Object.fromEntries(Object.keys(questions).map(name => [name, { yes: 0, no: 0, cannot_tell: 1 }])) });

/** The faults that an answer is sure of. One that does not fit the form counts as «cannot tell». */
export const faults = answer => Object.keys(QUESTIONS).filter(name => {
  const said = answer?.answers?.[name], all = said && OPTIONS.map(option => said[option]);
  return all && all.every(n => typeof n === "number" && n >= 0 && n <= 1) && Math.abs(all[0] + all[1] + all[2] - 1) < 0.02 && said.yes >= SURE;
});
