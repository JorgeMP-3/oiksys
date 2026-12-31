// What cannot be seen is refused in every text that somebody says yes to. The pages have a copy of the list of the portal
// (src/characters.mjs), and what comes from a program or a letter has its own: here each character there is goes through all of them. The installer has
// the last one: deploy/server/test/site.py.
import assert from "node:assert/strict";
import { test } from "node:test";
import { clean, JOINED as shown, visible } from "../public/_frame/v1/typed.js";
import { seen } from "../deploy/plane-tasks/server/text.mjs";
import { lineOf, readable } from "../deploy/server/mail-out/letter.mjs";
import { cleaned } from "../deploy/server/mcp-out/mcp-out.mjs";
import { JOINED, legible } from "../src/characters.mjs";
import { LINES, plain, written } from "../src/context.mjs";
import { replyText } from "../src/mail-reply.mjs";

const passes = (run) => { try { run(); return true; } catch { return false; } };
const text = (value) => passes(() => plain(value, 100, LINES)), title = (value) => passes(() => plain(value, 100, ""));
const code = (point) => "U+" + point.toString(16).toUpperCase().padStart(4, "0");

test("a page takes out exactly the characters that the portal refuses because no screen draws them", () => {
  const page = [], refused = [], out = [];
  for (let point = 0; point <= 0x10ffff; point++) {
    const one = "a" + String.fromCodePoint(point) + "b", portal = title(one), drawn = visible(one);
    if (!portal) refused.push(point);
    // Of the rest that a title refuses, a text keeps the lines, and the form says that the others do not go.
    if (portal ? drawn !== written(one, 100, "") : (drawn === "ab") !== !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(one)) page.push(code(point));
    if (portal && drawn !== one) out.push(point);
  }
  assert.deepEqual(page, []);
  const ranges = (all) => all.reduce((said, point) => { const last = said.at(-1); if (last?.[1] === point - 1) last[1] = point; else said.push([point, point]); return said; }, []).map(([from, to]) => (from === to ? code(from) : `${code(from)}-${code(to)}`)).join(" ");
  // What draws nothing where it is alone is not refused: it goes out of what is written, there and here. The spaces of other widths are a space.
  assert.equal(ranges(out), "U+00A0 U+00AD U+061C U+1680 U+180E U+2000-U+200F U+202F U+205F-U+2064 U+206A-U+206F U+2800 U+3000 U+3164 U+FEFF U+FFA0 U+FFFC U+1D159");
  assert.equal(ranges(refused), "U+0000-U+001F U+007F-U+009F U+034F U+0600-U+0605 U+06DD U+070F U+0890-U+0891 U+08E2 U+115F-U+1160 U+17B4-U+17B5 U+180B-U+180D U+180F U+2028-U+202E U+2065-U+2069 U+D800-U+DFFF U+FE00-U+FE0F U+FFF0-U+FFFB U+110BD U+110CD U+13430-U+1343F U+1BCA0-U+1BCA3 U+1D173-U+1D17A U+E0000-U+E0FFF");
});

test("what no list of Unicode says is drawn stays in what is written, in what a program or a letter says and in what is copied", () => {
  const letter = (one) => readable(Buffer.from(one), { type: "text/plain", charset: "utf-8" }).body, stays = { written: (one) => { try { return written(one, 100, LINES); } catch { return ""; } }, typed: clean, copied: seen, letter, "one line of a letter": (one) => lineOf(one, 100), program: (one) => cleaned(one, 100, true).text };
  for (const [name, does] of Object.entries(stays)) {
    const left = [];
    for (let point = 0; point <= 0x10ffff; point++) { const one = String.fromCodePoint(point); if (/[\p{Cf}\p{Default_Ignorable_Code_Point}\ufffc\u2028\u2029\u2800]/u.test(one) && does("a" + one + "b").includes(one)) left.push(code(point)); }
    assert.deepEqual(left, [], name);
    for (const one of ["❤️", "1️⃣", "👍🏽", "©️"]) assert.equal(does("a " + one + " b"), "a " + one + " b", name);
    for (const one of ["1\ufe0f", "❤️\ufe0f", "❤️\ufe01"]) assert.ok(!does("a " + one).includes(one), name + ": one for each sign that has it");
  }
});

// What an agent writes for somebody else, with another text inside in ways that no screen draws. Whoever says yes sees the first one alone.
test("a second text that nobody sees never leaves with the first", () => {
  const seen_ = "El cartel está mañana", secret = [..."El presupuesto es de 4.200 euros"].map((one) => one.codePointAt(0)), parts = secret.flatMap((one) => [one >> 4, one & 15]), pairs = secret.flatMap((one) => [6, 4, 2, 0].map((at) => (one >> at) & 3));
  const SPACES = "\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u202f\u205f\u3000", JOINS = "\u200c\u200d\u200e\u200f", LINE = "\u2028\u2029", all = (codes) => codes.map((one) => String.fromCodePoint(one)).join("");
  const text = (one) => written(one, 1000, LINES), refused = [all(parts.map((one) => 0xfe00 + one)), all(parts.map((one) => 0xe0100 + one)), " ❤️" + all(parts.map((one) => 0xfe0e + (one & 1))), all(secret.map((one) => 0xe0000 + one)), "\u034f\u115f\u17b4"];
  for (const does of [text, replyText]) {
    for (const one of refused) assert.equal(passes(() => does(seen_ + one)), false, "refused, so nobody waits for it");
    assert.equal(does(seen_ + parts.map((one) => SPACES[one]).join("") + "\nGracias"), seen_ + "\nGracias");
    assert.equal(does("El" + pairs.map((one) => JOINS[one]).join("") + " cartel está mañana"), seen_);
    assert.equal(does("El cartel" + " ".repeat(400) + "está " + parts.map((one) => SPACES[one]).join("") + "mañana"), seen_, "a page draws many spaces as one");
    assert.equal(does("Hola" + parts.map((one) => LINE[one & 1]).join("").slice(0, 2) + "adiós"), "Hola\n\nadiós", "lines, and seen as lines");
    assert.equal(does("El 👩\u200d\u200d👧 y 👩\u200d"), "El 👩👧 y 👩");
    // By then it is as it was going to leave: asked for again, it is the same.
    for (const one of ["👩‍👩‍👧 ❤️ 1️⃣ 🏳️‍🌈 ❤️‍🔥 👍🏽", "می‌خواهم", "Lista:\n  - uno\n    - dos", "Paga a 30 días,\n\ncon recibo"]) assert.equal(does(one), one);
  }
});

test("what a page takes out of what is written leaves nothing that the portal refuses, whatever it is mixed with", () => {
  const some = ["a", "1", "#", " ", "\n", "👩", "❤", "🏽", "م", "\u200d", "\u200c", "\u200b", "\ufe0f", "\ufe0e", "\ufe01", "\u20e3", "\u202e", "\u3164", "\u2003", "\u2028", "\u034f", "\u{e0061}"];
  let seed = 7;
  const next = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  for (let n = 0; n < 40_000; n++) {
    const one = Array.from({ length: 2 + next(9) }, () => some[next(some.length)]).join(""), sent = clean(one);
    if (sent && legible(sent, LINES)) assert.equal(written(sent, 100, LINES), sent, JSON.stringify(one)); else assert.ok(!/[^\s\ufe0e\ufe0f\u200c\u200d]/u.test(sent), JSON.stringify([one, sent]));
    let kept = null;
    try { kept = written(one, 100, LINES); } catch { continue; }
    assert.equal(written(kept, 100, LINES), kept, JSON.stringify(one));
  }
});

test("what joins several emojis, or two letters that are written joined, is the same for the page and for the portal, and it joins nothing else", () => {
  assert.equal(String(shown), String(JOINED));
  const joins = (one) => (one.match(JOINED) ?? []).length;
  assert.deepEqual(["👩‍👩‍👧", "👩🏽‍💻", "🏳️‍🌈", "❤️‍🔥"].map(joins), [2, 1, 1, 1]);
  assert.deepEqual(["a\u200db", "👩\u200d", "\u200d👩", "👩\u200d\u200d👧", "1\u200d👧", "می\u200c\u200cخواهم"].map(joins), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(["می\u200cخواهم", "क्\u200dष"].map(joins), [1, 1]);
});

test("what people write goes on passing: accents, emojis of several pieces and other alphabets", () => {
  for (const one of ["¿Cómo pagan? Año, pingüino, l·l", "e\u0301", "👩‍💻", "👩‍🎨", "❤️", "👨‍👩‍👧‍👦", "👍🏽", "🇪🇸", "#️⃣", "می‌خواهم", "שלום", "日本語"]) assert.deepEqual([title(one), written(one, 100, ""), text(one), clean(one)], [true, one, true, one], one);
  assert.deepEqual([text("a\n\tb"), title("a\nb"), title("\u3164")], [true, false, false]);
  assert.equal(clean(" \u202a+34 600 000 000\u202c\r\nllamar "), "+34 600 000 000\nllamar", "a number copied from a list of contacts");
  assert.equal(written("\ufeffPa\u00adga a\u3164\u200b30\u2060 días", 14, ""), "Paga a 30 días", "what is copied from a web, counted as it is read");
  assert.deepEqual([passes(() => written("\u200b\u2060", 100, "")), passes(() => written("a\u202eb", 100, ""))], [false, false]);
});
