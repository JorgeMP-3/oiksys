// A text as it is drawn: a number and its sign, or its month, never go on two lines, whoever wrote them («239 €», «12 dic»,
// «1080 × 1350»). Only what is drawn: what is kept, what is sent and what is written in a form stay as they were written.
// No screen here.
const SIGN = "[€$£%‰°]|(?:[mcdk]?m[²³2]?|[mk]?g|[mc]?l|h|min|s|px|ene|feb|mar|abr|may|jun|jul|ago|sept?|oct|nov|dic)(?![\\p{L}\\p{N}])";
const AFTER = new RegExp(`(\\d)[ \\t]+(?=${SIGN})`, "gu"), BEFORE = /([€$£])[ \t]+(?=\d)/gu, TIMES = /(\d) *([×x]) *(?=\d)/gu;
export const together = (text) => (typeof text === "string" ? text.replace(AFTER, "$1\u00a0").replace(BEFORE, "$1\u00a0").replace(TIMES, (all, before, sign) => (all.includes(" ") ? `${before}\u00a0${sign}\u00a0` : all)) : text);
