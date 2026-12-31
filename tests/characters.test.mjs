// What cannot be seen is refused in every text that somebody says yes to. The pages have a copy of the list of the portal
// (src/characters.mjs), and here each character there is goes through both. The installer has the third one: deploy/server/test/site.py.
import assert from "node:assert/strict";
import { test } from "node:test";
import { clean, JOINED as shown, visible } from "../public/_frame/v1/typed.js";
import { JOINED } from "../src/characters.mjs";
import { LINES, plain, written } from "../src/context.mjs";

const passes = (run) => { try { run(); return true; } catch { return false; } };
const text = (value) => passes(() => plain(value, 100, LINES)), title = (value) => passes(() => plain(value, 100, ""));
const code = (point) => "U+" + point.toString(16).toUpperCase().padStart(4, "0");

test("a page takes out exactly the characters that the portal refuses because no screen draws them", () => {
  const page = [], refused = [], out = [];
  for (let point = 0; point <= 0x10ffff; point++) {
    const one = "a" + String.fromCodePoint(point) + "b", portal = title(one);
    if (!portal) refused.push(point);
    // Of the rest that a title refuses, a text keeps the lines, and the form says that the others do not go.
    if (portal ? visible(one) !== written(one, 100, "") : (visible(one) === "ab") !== !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(one)) page.push(code(point));
    if (portal && visible(one) !== one) out.push(code(point));
  }
  assert.deepEqual(page, []);
  // What draws nothing is not refused: it goes out of what is written, there and here.
  assert.deepEqual(out, ["U+00AD", "U+180E", "U+200B", "U+2060", "U+2061", "U+2062", "U+2063", "U+2064", "U+206A", "U+206B", "U+206C", "U+206D", "U+206E", "U+206F", "U+3164", "U+FEFF", "U+FFA0"]);
  const ranges = refused.reduce((all, point) => { const last = all.at(-1); if (last?.[1] === point - 1) last[1] = point; else all.push([point, point]); return all; }, []);
  assert.deepEqual(ranges.map((range) => range.map(code).join("-")), ["U+0000-U+001F", "U+007F-U+009F", "U+2028-U+202E", "U+2066-U+2069", "U+D800-U+DFFF", "U+E0000-U+E0FFF"]);
});

test("what joins several emojis is the same for the page and for the portal, and it joins nothing else", () => {
  assert.equal(String(shown), String(JOINED));
  const joins = (one) => (one.match(JOINED) ?? []).length;
  assert.deepEqual(["👩‍👩‍👧", "👩🏽‍💻", "🏳️‍🌈", "❤️‍🔥"].map(joins), [2, 1, 1, 1]);
  assert.deepEqual(["a\u200db", "👩\u200d", "\u200d👩", "👩\u200d\u200d👧", "1\u200d👧", "می\u200cخواهم"].map(joins), [0, 0, 0, 0, 0, 0]);
});

test("what people write goes on passing: accents, emojis of several pieces and other alphabets", () => {
  for (const one of ["¿Cómo pagan? Año, pingüino, l·l", "e\u0301", "👩‍💻", "👩‍🎨", "❤️", "👨‍👩‍👧‍👦", "👍🏽", "🇪🇸", "#️⃣", "می‌خواهم", "שלום", "日本語"]) assert.deepEqual([title(one), written(one, 100, ""), text(one), clean(one)], [true, one, true, one], one);
  assert.deepEqual([text("a\n\tb"), title("a\nb"), title("\u3164")], [true, false, false]);
  assert.equal(clean(" \u202a+34 600 000 000\u202c\r\nllamar "), "+34 600 000 000\nllamar", "a number copied from a list of contacts");
  assert.equal(written("\ufeffPa\u00adga a\u3164\u200b30\u2060 días", 14, ""), "Paga a 30 días", "what is copied from a web, counted as it is read");
  assert.deepEqual([passes(() => written("\u200b\u2060", 100, "")), passes(() => written("a\u202eb", 100, ""))], [false, false]);
});
