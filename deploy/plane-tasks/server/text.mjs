// The text of a piece as it goes to the project of another client («Copying», docs/contracts/oiksys-plane-tasks-v1.md). Whoever only sees the
// second one must not learn of the first. So nothing is taken out of what there was: it is read once, from beginning to end, and only what
// is known here is written again. No expression looks back or ahead in the whole text: a long one takes as long as it is long.
import { domainToASCII, domainToUnicode } from "node:url";

/** What is written again, always without the attributes it had. */
const PLAIN = new Set(["p", "div", "span", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "code", "strong", "b", "em", "i", "u", "s", "strike", "del", "sub", "sup", "mark", "label", "table", "thead", "tbody", "tr", "th", "td"]), ALONE = new Set(["br", "hr"]);
/** What is inside these is not text. */
const HIDDEN = new Set(["script", "style", "template", "iframe", "noscript", "textarea", "title"]);
const PICTURES = new Set(["img", "image-component"]);
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", sol: "/", bsol: "\\", period: ".", colon: ":", num: "#", percnt: "%", lowbar: "_", hyphen: "-", dash: "-", shy: "\u00ad", iexcl: "¡", iquest: "¿", euro: "€", hellip: "…", ndash: "–", mdash: "—", laquo: "«", raquo: "»", middot: "·", ordf: "ª", ordm: "º", deg: "°",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", uuml: "ü", ccedil: "ç", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Ntilde: "Ñ", Uuml: "Ü", Ccedil: "Ç" };
// What nobody sees on a screen is not written again either: what draws nothing or turns the line round, and nothing that src/characters.mjs refuses stays. An
// emoji keeps the one that gives it its colours. A space of another width is a space, and only the one that does not part a line stays: a price has it.
const UNSEEN = /[^\P{Cc}\n]|[\p{Cf}\u2800\ufffc]|(?![\ufe0e\ufe0f])\p{Default_Ignorable_Code_Point}|(?<!(?![\d#*])\p{Emoji})(?<![\d#*](?=\ufe0f\u20e3))[\ufe0e\ufe0f]/gu;
export const seen = (text) => text.toWellFormed().replace(/\r\n?/g, "\n").replace(/(?!\u00a0)[\t\u2028\u2029\p{Zs}]/gu, " ").replace(UNSEEN, "");
/** A name, in one line. */
export const lineOf = (text) => seen(text).replace(/\s+/g, " ").trim();
const read = (text) => seen(text.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));?/g, (all, ten, sixteen, name) => {
  if (name) return Object.hasOwn(NAMED, name) ? NAMED[name] : all;
  const code = ten ? Number(ten) : Number.parseInt(sixteen, 16);
  return code && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : "";
}));
const written = (text) => text.replace(/[&<>"\u00a0]/g, (one) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\u00a0": "&nbsp;" })[one]);

const SPACE = /\s/, IDENTIFIER = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/;
/** A word as whoever opens it reads it: without what is not seen, without codes, and in small letters. */
function bare(word) {
  let one = word.replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, "");
  for (let n = 0; n < 3 && one.includes("%"); n++) one = one.replace(/(?:%[0-9a-f]{2})+/gi, (coded) => { try { return decodeURIComponent(coded); } catch { return coded; } });
  return one.normalize("NFKC").toLowerCase();
}
/**
 * What there is to know of this Plane so as not to say it. `outside`, its address with the workspace. `is(word)`: it is an address of it, however
 * it is written. An address of another program that is on the same machine is one too: it would say as much.
 */
function ours(outside) {
  const { hostname, pathname } = new URL(outside), hosts = [...new Set([hostname, domainToASCII(hostname), domainToUnicode(hostname)].map(bare))].filter(Boolean), space = bare(pathname.split("/").filter(Boolean).at(-1) ?? "");
  const inside = space && ["projects", "browse", "issues", "settings"].map((what) => `${space}/${what}`);
  return (word) => { const one = bare(word).replaceAll("\\", "/"); return hosts.some((host) => one.includes(host)) || Boolean(inside && inside.some((path) => one.includes(path))); };
}
/** An address of another place, as it is written again, or null. */
function elsewhere(address, is) {
  const clean = address.trim();
  if (!/^https?:\/\//i.test(clean) || is(clean)) return null;
  try { const url = new URL(clean); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !is(url.href) ? url.href : null; } catch { return null; }
}
/** A text without tags: each word that is an address of this Plane, or has the identifier of something of it, is «…». */
function words(text, is, tally = {}) {
  return text.split(/(\s+)/).map((word) => {
    if (!word || SPACE.test(word[0]) || !(is(word) || (IDENTIFIER.test(bare(word)) && !elsewhere(word, is)))) return word;
    tally.links = (tally.links ?? 0) + 1;
    return /^[([{«"'“‘¿¡]*/.exec(word)[0] + "…" + (/[^\p{L}\p{N}/\\]*$/u.exec(word.slice(-8))?.[0].replace(/[^)\]}»"'”’.,;:?!]/g, "") ?? "");
  }).join("");
}
export const nameFor = (name, { outside }) => words(lineOf(name), ours(outside)).trim();

/** What there is from `<` on: the name of a tag, whether it closes one, its attributes and where it ends. Null, it is only a sign. A tag that does not end takes the rest with it. */
function tagAt(html, start) {
  let at = start + 1;
  const closes = html[at] === "/";
  if (closes) at++;
  if (!/[a-z]/i.test(html[at] ?? "")) return null;
  const from = at, until = (stop) => { const first = at; while (at < html.length && !stop(html[at])) at++; return html.slice(first, at); };
  until((one) => SPACE.test(one) || one === "/" || one === ">");
  const name = html.slice(from, at).toLowerCase(), has = new Map();
  while (at < html.length && html[at] !== ">") {
    if (SPACE.test(html[at]) || html[at] === "/") { at++; continue; }
    const key = html[at] === "=" ? (at++, "=") : until((one) => SPACE.test(one) || one === "=" || one === "/" || one === ">").toLowerCase();
    until((one) => !SPACE.test(one));
    let value = "";
    if (html[at] === "=") {
      at++;
      until((one) => !SPACE.test(one));
      const quote = html[at];
      if (quote === '"' || quote === "'") { at++; value = until((one) => one === quote); at++; } else value = until((one) => SPACE.test(one) || one === ">");
    }
    if (!has.has(key)) has.set(key, read(value));
  }
  return { name, closes, has, end: Math.min(at + 1, html.length) };
}

/**
 * @param {string | null} html  the text of the first one
 * @param {{ outside: string, people: Map<string, unknown>, swap?: (text: string) => string, tally?: object }} o  `outside`, the address of Plane with its workspace; `people`, who is in
 *   the project of the second one; `swap`, what is changed in each piece of text; `tally`, where what does not go is counted: `pictures`, `mentions` and `links`
 */
export function textFor(html, { outside, people, swap = (one) => one, tally = {} }) {
  const from = html ?? "", is = ours(outside), out = [], open = [];
  const close = (name) => { const n = open.lastIndexOf(name); if (n >= 0) for (const one of open.splice(n).reverse()) out.push(`</${one}>`); };
  const start = (name, more = "") => { out.push(`<${name}${more}>`); open.push(name); };
  let at = 0;
  while (at < from.length) {
    const next = from.indexOf("<", at), stop = next < 0 ? from.length : next;
    let text = from.slice(at, stop);
    at = stop;
    let tag = null;
    if (next >= 0) {
      if (from.startsWith("<!--", at)) { const end = from.indexOf("-->", at + 4); at = end < 0 ? from.length : end + 3; }
      else if (from[at + 1] === "!" || from[at + 1] === "?") { const end = from.indexOf(">", at); at = end < 0 ? from.length : end + 1; }
      else { tag = tagAt(from, at); if (tag) at = tag.end; else { text += "<"; at++; } }
    }
    // Several spaces are drawn as one, so they are one. Where they are drawn as they are, they stay.
    if (text) { const said = swap(words(read(text), is, tally)); out.push(written(open.includes("pre") ? said : said.replace(/ {2,}/g, " "))); }
    if (!tag) continue;
    const { name, closes, has } = tag;
    if (closes) { if (PLAIN.has(name) || name === "a") close(name); }
    else if (HIDDEN.has(name)) { const end = new RegExp(`</${name}`, "gi"); end.lastIndex = at; at = end.exec(from)?.index ?? from.length; }
    else if (ALONE.has(name)) out.push(`<${name}>`);
    // The boxes to tick start again.
    else if (name === "ul") start(name, has.get("data-type") === "taskList" ? ' data-type="taskList"' : "");
    else if (name === "li") start(name, (has.get("data-type") === "taskItem" ? ' data-type="taskItem"' : "") + (has.has("data-checked") ? ' data-checked="false"' : ""));
    else if (name === "ol") start(name, /^\d{1,6}$/.test(has.get("start") ?? "") ? ` start="${has.get("start")}"` : "");
    else if (name === "input") { if (has.get("type")?.toLowerCase() === "checkbox") out.push('<input type="checkbox">'); }
    else if (name === "mention-component") { const who = has.get("entity_identifier"); if (has.get("entity_name") === "user_mention" && people.has(who)) out.push(`<mention-component entity_identifier="${written(who)}" entity_name="user_mention"></mention-component>`); else tally.mentions = (tally.mentions ?? 0) + 1; }
    else if (name === "a") { const href = elsewhere(has.get("href") ?? "", is); if (href && !open.includes("a")) start("a", ` href="${written(href)}"`); else if (!href) tally.links = (tally.links ?? 0) + 1; }
    else if (PICTURES.has(name)) tally.pictures = (tally.pictures ?? 0) + 1;
    else if (PLAIN.has(name)) start(name);
  }
  for (const one of open.reverse()) out.push(`</${one}>`);
  return out.join("") || "<p></p>";
}
/** What somebody reads of a text of here, with its lines and without tags. A box to tick is «☐», and a mention, «@…». */
export function readable(html) {
  const lines = html.replace(/<li[^>]*>/g, "\n• ").replace(/<input[^>]*>/g, "☐ ").replace(/<mention-component[^>]*>/g, "@…").replace(/<(?:br|hr|p|div|h[1-6]|tr|blockquote|pre|ul|ol)(?: [^>]*)?>/g, "\n").replace(/<\/t[dh]>/g, "  ").replace(/<[^>]*>/g, "");
  return read(lines).replace(/\n• \n+/g, "\n• ").replace(/[^\S\n]+\n/g, "\n").replace(/(?<=[^ \n]) {2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
// What a tag of here may say without being read: that a list has boxes, that they start again and the number of its first line.
const QUIET = /^<\/?[a-z0-9-]+(?: (?:data-type="task(?:List|Item)"|data-checked="false"|start="\d{1,6}"|type="checkbox"))*>$/;
/**
 * The same text for whoever says yes to it: also where each link leads and who each mention is (`called`, the name of an account). It is made from
 * what is going to be created, and if that says anything else, there is an error and nothing to say yes to.
 */
export function told(html, called) {
  const whole = html.replace(/<a href="([^"]*)">(.*?)<\/a>/gs, (_, address, inner) => (readable(inner) === read(address) ? inner : `${inner} (${address})`))
    .replace(/<mention-component entity_identifier="([^"]*)" entity_name="user_mention"><\/mention-component>/g, (_, id) => "@" + written(lineOf(called(read(id)))));
  if ([...whole.matchAll(/<[^>]*>/g)].some(([tag]) => !QUIET.test(tag))) throw Error("text: something of it would not be read");
  return readable(whole);
}
const AMOUNT = "(?:\\d{1,3}(?:[. \\u00a0\\u202f]\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)", PRICE = new RegExp(`(?<![\\p{L}\\p{N}]|\\p{N}[.,])(?:€\\s?${AMOUNT}|${AMOUNT}\\s?(?:€|eur(?:os?)?(?!\\p{L})))`, "giu");
/** The prices in euros of some texts, each one once, as they are written there. */
export const pricesIn = (texts) => [...new Set(texts.flatMap((one) => [...seen(one).matchAll(PRICE)].map(([price]) => price.replace(/\s+/g, " "))))];
/** Another price in the place of one. A number alone keeps the euros as they were written. */
export const priceLike = (price, other) => (/^\d[\d.,\s]*$/.test(other.trim()) ? price.replace(/\d[\d.,\s]*\d|\d/, () => other.trim()) : other);
/** What changes some words for others, wherever they are whole: «39 €» is not in «139 €», and it is in «39&nbsp;€». `count`, how many times each one has been found. */
export function swapping(pairs) {
  const count = pairs.map(() => 0), whole = pairs.map(({ text }) => {
    const words_ = text.trim().split(/\s+/).map(RegExp.escape).join("\\s+");
    return new RegExp((/^[\p{L}\p{N}]/u.test(text.trim()) ? "(?<![\\p{L}\\p{N}]|\\p{N}[.,])" : "") + words_ + (/[\p{L}\p{N}]$/u.test(text.trim()) ? "(?![\\p{L}\\p{N}]|[.,]\\p{N})" : ""), "gu");
  });
  return { count, swap: (one) => pairs.reduce((said, { with: other }, n) => said.replace(whole[n], () => { count[n]++; return seen(other); }), one),
    /** How many times each one is in a text, without changing it. */
    found: (one) => whole.map((which) => [...one.matchAll(which)].length) };
}
