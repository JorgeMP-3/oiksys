// OikSys frame v1 · what somebody has typed or pasted, as it is sent. No DOM here.
//
// The server refuses what no screen draws, or takes it out (src/characters.mjs, that a page cannot load, and that says why each one). A telephone
// number copied from a list of contacts brings some, and whoever pastes it cannot find them: all of them go out here, so that what is in front is what
// is counted, compared and sent. tests/characters.test.mjs says that these lists and those are the same.
const LETTER = `[${["Arab", "Deva", "Beng", "Guru", "Gujr", "Orya", "Taml", "Telu", "Knda", "Mlym", "Sinh"].map((name) => `\\p{scx=${name}}`).join("")}]`;
/** What joins two emojis in one, or two letters of those alphabets. */
export const JOINED = new RegExp(`(?<=\\p{Extended_Pictographic}[\\ufe0f\\u{1f3fb}-\\u{1f3ff}]?)\\u200d(?=\\p{Extended_Pictographic})|(?<=${LETTER})[\\u200c\\u200d](?=${LETTER})`, "gu");
const OWN = /(?<=(?![\d#*])\p{Emoji})[\ufe0e\ufe0f]|(?<=[\d#*])\ufe0f(?=\u20e3)/u;
const EMPTY = new RegExp(`[\\u00ad\\u061c\\u180e\\u200b\\u200e\\u200f\\u2060-\\u2064\\u206a-\\u206f\\ufeff\\ufffc]|(?!${JOINED.source})[\\u200c\\u200d]`, "gu");
const GAP = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u2800\u3000\u3164\uffa0\u{1d159}]/gu;
const UNSEEN = new RegExp(`(?!${EMPTY.source}|${JOINED.source}|${GAP.source}|${OWN.source})[\\p{Cf}\\p{Default_Ignorable_Code_Point}]`, "gu");
/** The same words without them: what a form opens with, so that what is in front is what will be sent. */
export const visible = (text) => text.replace(UNSEEN, "").replace(EMPTY, "").replace(/[\u2028\u2029]/g, "\n").replace(GAP, " ").split("\n").map((line) => line.trimEnd()).join("\n").replace(/(?<=[^ \n]) {2,}/g, " ");
export const clean = (text) => visible(text).replaceAll("\r\n", "\n").trim();
