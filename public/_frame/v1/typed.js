// OikSys frame v1 · what somebody has typed or pasted, as it is sent. No DOM here.
//
// The server refuses the characters that nobody sees and that change what is read (src/characters.mjs, that a page cannot
// load). A telephone number copied from a list of contacts brings some, and whoever pastes it cannot find them: they
// go out here. tests/characters.test.mjs says that this list and that one are the same.
const UNSEEN = /[\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e0fff}]/gu;
/** The same words without them: what a form opens with, so that what is in front is what will be sent. */
export const visible = (text) => text.replace(UNSEEN, "");
export const clean = (text) => visible(text).replaceAll("\r\n", "\n").trim();
