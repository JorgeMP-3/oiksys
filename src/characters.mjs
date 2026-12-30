// The characters that a text may not have when somebody is going to say yes to it, because what is read would not be what is
// there. Two more places have their own copy, and a test compares each with this one: the pages, which take them out of what is
// pasted (public/_frame/v1/typed.js, tests/characters.test.mjs), and the installer, which refuses them in the manifest of an
// application, with the ones that a question may keep and a label does not need (deploy/server/applications.py, test/site.py).

// They draw nothing, or show the rest in another order: the orders of direction, and the «tag» characters and the others of
// their plane. The ones that emojis and some languages need, as U+200D, are not here.
export const UNSEEN = /[\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e0fff}]/gu;
// They draw nothing either, and hide nothing: they come with what is copied from a web or a chat, whoever pastes them cannot find them, and they
// cut in two a word that somebody looks for later. No language or emoji of ours needs them, so they go out of what is written (`bare`), and
// nothing is refused for them. U+3164 draws a gap: it stays as a space. The pages have a copy of both (typed.js).
const EMPTY = /[\u00ad\u180e\u200b\u2060-\u2064\u206a-\u206f\ufeff]/g, GAP = /[\u3164\uffa0]/g;
/** The same words, as they are read, without what is not there for anybody. */
export const bare = (text) => text.replace(EMPTY, "").replace(GAP, " ");
// What joins several emojis in one, 👩‍👩‍👧. It draws nothing, and it hides nothing between two of them.
export const JOINED = /(?<=\p{Extended_Pictographic}[\ufe0f\u{1f3fb}-\u{1f3ff}]?)\u200d(?=\p{Extended_Pictographic})/gu;
// With something that can be seen.
const SEEN = /[^\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** Whether a text can be read as it is: something in it is seen, nothing hides, and it is one line. `allowed`: the lines and tabs that it may keep. */
export const legible = (text, allowed = "") => text.isWellFormed() && SEEN.test(text) && text.search(UNSEEN) < 0 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text.replace(allowed, ""));

/** Whether the name of a person holds an address, that never goes out. Other characters are read as the same sign («＠», «﹫»), and count as it. */
export const holdsAddress = (name) => name.normalize("NFKC").includes("@");
