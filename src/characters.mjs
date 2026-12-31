// What a screen draws and what it does not, in one place, because what somebody reads before their yes has to be what leaves with it. Every character
// that no screen draws is here: it is of the sign beside it (OWN and JOINED), it goes out by itself (`bare`), or the text is refused (UNSEEN).
// The others that need it have a copy of their own, and a test compares each with this one, character by character: the pages
// (public/_frame/v1/typed.js), what is copied from one task to another (deploy/plane-tasks/server/text.mjs) and what comes from a letter or a program of
// outside (deploy/server/mail-out/letter.mjs) in tests/characters.test.mjs, and the installer (deploy/server/applications.py) in deploy/server/test/site.py.

// The alphabets that are written joined, as the one of Persian and those of India. There, what joins or parts two letters changes how both are drawn.
const LETTER = `[${["Arab", "Deva", "Beng", "Guru", "Gujr", "Orya", "Taml", "Telu", "Knda", "Mlym", "Sinh"].map((name) => `\\p{scx=${name}}`).join("")}]`;
/** What joins two emojis in one, 👩‍👩‍👧, or is between two of those letters: one alone. */
export const JOINED = new RegExp(`(?<=\\p{Extended_Pictographic}[\\ufe0f\\u{1f3fb}-\\u{1f3ff}]?)\\u200d(?=\\p{Extended_Pictographic})|(?<=${LETTER})[\\u200c\\u200d](?=${LETTER})`, "gu");
// What gives an emoji its colours or takes them away, one after a sign that has them: ❤️, and 1️⃣ with its square.
const OWN = /(?<=(?![\d#*])\p{Emoji})[\ufe0e\ufe0f]|(?<=[\d#*])\ufe0f(?=\u20e3)/u;
// They hide nothing where they are alone: they come with what is copied from a web, a chat or a document with a picture, whoever pastes them cannot
// find them, and they cut in two a word that somebody looks for later. So they go out of what is written, and nothing is refused for them.
const EMPTY = new RegExp(`[\\u00ad\\u061c\\u180e\\u200b\\u200e\\u200f\\u2060-\\u2064\\u206a-\\u206f\\ufeff\\ufffc]|(?!${JOINED.source})[\\u200c\\u200d]`, "gu");
// Each of these draws a gap, and nobody tells one from another: it stays as a space.
const GAP = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u2800\u3000\u3164\uffa0\u{1d159}]/gu;
/** All the rest that draws nothing, or that shows the text in another order. Many of them in a row are a second text that nobody sees. */
export const UNSEEN = new RegExp(`(?!${EMPTY.source}|${JOINED.source}|${GAP.source}|${OWN.source})[\\p{Cf}\\p{Default_Ignorable_Code_Point}]`, "gu");
/** The same words, as they are read, without what is not there for anybody. Nor more than one space between two words or any at the end of a line: a page
 * draws them as one or as none, so their number would be something that leaves and nobody saw. Those that begin a line stay, and are drawn. */
export const bare = (text) => text.replace(EMPTY, "").replace(/[\u2028\u2029]/g, "\n").replace(GAP, " ").split("\n").map((line) => line.trimEnd()).join("\n").replace(/(?<=[^ \n]) {2,}/g, " ");
// With something that can be seen.
const SEEN = /[^\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** Whether a text can be read as it is: something in it is seen, nothing hides, and it is one line. `allowed`: the lines and tabs that it may keep. */
export const legible = (text, allowed = "") => text.isWellFormed() && SEEN.test(text) && text.search(UNSEEN) < 0 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text.replace(allowed, ""));

/** Whether the name of a person holds an address, that never goes out. Other characters are read as the same sign («＠», «﹫»), and count as it. */
export const holdsAddress = (name) => name.normalize("NFKC").includes("@");
// What parts a name from the words around it. With one inside, a name could close its own marks and go on as if it were us.
const MARKS = /[<>«»≪≫《》]/u;
/** A name that comes in a file or a delivery, as it can be shown between «»: one line that hides nothing, without an address. If not, null. */
export const claimed = (name) => {
  const text = typeof name === "string" ? bare(name).trim() : "";
  return text.length <= 120 && legible(text) && !MARKS.test(text) && !holdsAddress(text) ? text : null;
};
