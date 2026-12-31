// Only a site that can be shown as written in a confirmed note is a link.
import assert from "node:assert/strict";
import test from "node:test";
import { noteLinks } from "../public/_frame/v1/note-links.js";

test("the address stays whole inside a sentence and includes its query and fragment", () => {
  const full = "HTTPS://Fotos.example:8443/Álbum_(1)?a=3&b=2#marca";
  const text = "🎁 Antes (" + full + "). Luego «https://ejemplo.test/Guía», y https://[::1]/.";
  const links = [...noteLinks(text)];
  assert.deepEqual(links.map(one => text.slice(one.start, one.end)), [full, "https://ejemplo.test/Guía", "https://[::1]/"]);
  assert.deepEqual(links.map(one => one.host), ["fotos.example:8443", "ejemplo.test", "[::1]"]);
  assert.equal(links[0].href, new URL(full).href);
});
test("a name before the site, a broken address, a different scheme or an invisible control stays text", () => {
  for (const text of ["http://fotos.example", "//fotos.example", "mailto:info@example.test", "https://", "https:///fotos.example",
    "https://ana@fotos.example/", "https://@fotos.example/", "https://ana:ejemplo@fotos.example/", "https://:ejemplo@fotos.example/",
    "https://fotos.example\\copia", "https://fotos.example:99999/", "https://fo\u200btos.example/", "https://%66otos.example/",
    "prefijohttps://fotos.example", "http://example.test/https://fotos.example", "https://fotos.example/\u202emarca"]) {
    assert.deepEqual([...noteLinks(text)], [], text);
  }
  assert.equal([...noteLinks("https://fotos.example/personas/@ana")][0].host, "fotos.example");
});
test("the destination stays the same all the way to the end of a long address", () => {
  const text = "https://fotos.example/" + "a".repeat(3000);
  assert.deepEqual([...noteLinks(text)], [{ start: 0, end: text.length, href: text, host: "fotos.example" }]);
});
