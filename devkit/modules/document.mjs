// Whether a page of a tool may be served in the box (oiksys-caja.v1). The kit, the publisher and the portal ask here, so
// they say the same. It has no dependencies, like the rest of the kit.
//
// Only what the browser follows while it reads the page counts, before the guard of the box can stop it. The text and
// the identifiers may say anything.
const HINT = /(?<![\w-])(?:dns-prefetch|preconnect|prerender)(?![\w-])/i;
const PREFETCH_CONTROL = /x-dns-prefetch-control/i;
const TAG = /<(link|meta)(?=[\t\n\f\r />])/gi;
const ATTRIBUTE = /[\t\n\f\r /]*([^\t\n\f\r />][^\t\n\f\r />=]*)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r >]*)))?/y;

// The browser decodes these inside an attribute: dns&#45;prefetch asks for the name all the same.
const decode = value => value.replace(/&#(?:x([0-9a-f]+)|([0-9]+));?/gi, (all, hex, decimal) => {
  const code = hex ? parseInt(hex, 16) : parseInt(decimal, 10);
  return code < 128 ? String.fromCharCode(code) : all;
});

/**
 * The first link that asks for a name in advance, or the meta that lets the browser do it by itself, as `{index, word}`;
 * null if there is none.
 *
 * It does not follow the page as a browser does, which would need a whole parser. It looks at every place where the text
 * says `<link` or `<meta`, wherever that is, so it can see one that is not (inside a <title>) and never misses one that
 * is. A comment is only skipped up to its first `>`: whatever else the browser took that `<!--` for, an attribute or the
 * text of a <title>, it needs a `>` to get out of there and find a link.
 */
export function nameLookup(html) {
  const text = html.replace(/<!--[^>]*/g, comment => comment.replace(/[^\n]/g, " "));
  let read = 0;
  for (const tag of text.matchAll(TAG)) {
    const start = tag.index + tag[0].length, [name, value] = tag[1].toLowerCase() === "link" ? ["rel", HINT] : ["http-equiv", PREFETCH_CONTROL];
    let at = start;
    for (;;) {
      ATTRIBUTE.lastIndex = at;
      const attribute = ATTRIBUTE.exec(text);
      if (!attribute) break;
      at = ATTRIBUTE.lastIndex;
      const word = attribute[1].toLowerCase() === name && value.exec(decode(attribute[2] ?? attribute[3] ?? attribute[4] ?? ""));
      if (word) return { index: tag.index, word: word[0] };
    }
    // Tags written one inside another would be read again and again. No page needs that.
    if ((read += at - start) > 4 * text.length) return { index: tag.index, word: tag[1] };
  }
  return null;
}

/**
 * `{text}` if the page may be served, or `{problem, index, word?}`:
 *
 * - `encoding`: it is not clean UTF-8, or has a NUL. Another encoding would hide the rest.
 * - `shadowroot`: it says that word in any form. A declarative shadow root creates its content without the guard seeing
 *   it, and a frame in there would have the whole of WebRTC.
 * - `lookup`: what nameLookup finds.
 */
export function readDocument(bytes) {
  let text;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return { problem: "encoding", index: 0 }; }
  if (text.includes("\0")) return { problem: "encoding", index: text.indexOf("\0") };
  const shadow = text.search(/shadowroot/i);
  if (shadow >= 0) return { problem: "shadowroot", index: shadow };
  const lookup = nameLookup(text);
  return lookup ? { problem: "lookup", ...lookup } : { text };
}
