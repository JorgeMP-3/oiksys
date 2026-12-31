// Addresses in ordinary sentences, with offsets into the original note. No request goes to the site.
const ADDRESS = /(?<![^\s([{«“‘"'])https:\/\/[^\s<>"«»“”‘’]+/giu;
function endOf(value) {
  // A full stop or the closing parenthesis of the sentence is not part of the address.
  let end = value.replace(/[.,;:!?'…]+$/u, "").length;
  for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
    let extra = value.split(close).length - value.split(open).length;
    while (extra-- > 0 && value[end - 1] === close) end--;
  }
  return end;
}

export function* noteLinks(text) {
  for (const { 0: value, index } of text.matchAll(ADDRESS)) {
    const raw = value.slice(0, endOf(value)), site = raw.slice(8).split(/[/?#]/u, 1)[0];
    if (!site || /[@%]/u.test(site) || /[\\\p{Cc}\p{Cf}]/u.test(raw)) continue;
    let url;
    try { url = new URL(raw); } catch { continue; }
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) continue;
    yield { start: index, end: index + raw.length, href: url.href, host: url.host };
  }
}
