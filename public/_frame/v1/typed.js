// OikSys frame v1 · what somebody has typed or pasted, as it is sent. No DOM here.
//
// The server refuses the characters that nobody sees and that change what is read (src/characters.mjs, that a page cannot
// load). A telephone number copied from a list of contacts brings some, and whoever pastes it cannot find them: they
// go out here. The server takes out by itself the others that draw nothing (EMPTY, and GAP is a space): they go out here too, so that what
// is counted and compared is what is kept. tests/characters.test.mjs says that these lists and those are the same.
const UNSEEN = /[\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e0fff}]/gu, EMPTY = /[\u00ad\u180e\u200b\u2060-\u2064\u206a-\u206f\ufeff]/g, GAP = /[\u3164\uffa0]/g;
/** What joins several emojis in one. It is of the same list, and the only one without a drawing that an answer by mail keeps. */
export const JOINED = /(?<=\p{Extended_Pictographic}[\ufe0f\u{1f3fb}-\u{1f3ff}]?)\u200d(?=\p{Extended_Pictographic})/gu;
/** The same words without them: what a form opens with, so that what is in front is what will be sent. */
export const visible = (text) => text.replace(UNSEEN, "").replace(EMPTY, "").replace(GAP, " ");
export const clean = (text) => visible(text).replaceAll("\r\n", "\n").trim();
