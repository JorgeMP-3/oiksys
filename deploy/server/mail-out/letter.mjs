// What a letter says, for whoever has to read it (docs/contracts/oiksys-mail-v1.md, section 4). A stranger wrote all of it: here it only becomes
// text, without what is not seen, and nothing of it is a reason to do anything.
import { parse } from "parse5";
import { lookFor } from "../way-out/way-out.mjs";

/** What is given of the text of a letter, in characters as the portal counts them (UTF-16, where an emoji is two). */
export const TEXT = 4000;
/** The start of a text, without half an emoji at the end. */
export const start = (text, most) => (text.length <= most ? text : text.slice(0, most).replace(/[\uD800-\uDBFF]$/, ""));
// What a person says of somebody and is not their name: «Luis, el de la imprenta».
const SMALL = new Set(["de", "del", "la", "el", "los", "las", "y", "e", "of", "the", "and"]);

/** The words of a name or an address, without capitals or accents. */
const words = (text) => String(text ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** The words that count of whom a person asks about, as they are compared. */
export function askedOf(who) {
  const all = words(who);
  return all.some((word) => !SMALL.has(word)) ? all.filter((word) => !SMALL.has(word)) : all;
}
/** Whether a letter is from whom the person says: the whole of an address, or whole words of the name or the address. «Luis» is not «Luisa». */
export function isFrom(who, { name, address }) {
  const whole = who.trim().toLowerCase(), own = String(address ?? "").toLowerCase();
  if (whole.includes("@")) return whole === own;
  const asked = askedOf(who);
  // The end of an address, «.es», is of everybody.
  const has = new Set([...words(name), ...words(own.replace(/\.[^.@]*$/, ""))]);
  return asked.length > 0 && asked.every((word) => has.has(word));
}

// What no screen draws or changes the order of what is read, and nothing that src/characters.mjs refuses stays. An emoji keeps the one that gives it its colours.
export const UNSEEN = /[\p{Cf}\p{Co}\p{Cn}\u2800\ufffc]|(?![\ufe0e\ufe0f])\p{Default_Ignorable_Code_Point}|(?<!(?![\d#*])\p{Emoji})(?<![\d#*](?=\ufe0f\u20e3))[\ufe0e\ufe0f]/gu;
/** One line without what is not seen or changes the order of what is read, or null. */
export function lineOf(text, most) {
  const line = String(text ?? "").toWellFormed().replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(UNSEEN, "").replace(/\s+/gu, " ").trim();
  return line ? (line.length > most ? start(line, most - 1) + "…" : line) : null;
}

/** The bytes of a part, as they were before the post packed them. */
export function unpacked(bytes, encoding) {
  if (encoding === "base64") return Buffer.from(bytes.toString("latin1"), "base64");
  if (encoding !== "quoted-printable") return bytes;
  return Buffer.from(bytes.toString("latin1").replace(/[ \t]*=\r?\n|=[0-9A-Fa-f]?$/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, code) => String.fromCharCode(parseInt(code, 16))), "latin1");
}
function decoded(bytes, charset) {
  const as = (label, fatal) => { try { return new TextDecoder(label, { fatal }).decode(bytes); } catch { return null; } };
  // Many say one thing and write another. What reads as UTF-8 from end to end is UTF-8.
  const said = String(charset ?? "").trim().toLowerCase();
  return as("utf-8", true) ?? (said && !/^(?:us-ascii|utf-?8)$/.test(said) ? as(said, false) : null) ?? (/^utf-?8$/.test(said) ? as("utf-8", false) : as("windows-1252", false));
}

const SKIP = new Set(["head", "script", "style", "title", "template", "noscript", "object", "svg", "math", "select", "textarea"]);
const BLOCK = new Set(["address", "article", "blockquote", "div", "dl", "dt", "dd", "fieldset", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "ol", "p", "pre", "section", "table", "tr", "ul"]);
// The person who opens this letter does not see it, so whoever reads for them is not told as if they did.
const hidden = (attrs = []) => attrs.some(({ name, value }) => name === "hidden" || name === "aria-hidden" && value === "true"
  || name === "style" && /(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d]*[1-9])|font-size\s*:\s*0(?![.\d]*[1-9])|max-height\s*:\s*0(?![.\d]*[1-9]))/i.test(value));
/** The text that is seen in a page. One after another and not one inside another: a letter can nest thousands. */
export function textOf(html, original = false) {
  const out = [], left = [parse(html)];
  while (left.length) {
    const node = left.pop();
    if (typeof node === "string") { out.push(node); continue; }
    if (node.nodeName === "#text") { out.push(node.value.replace(/\s+/g, " ")); continue; }
    if (node.nodeName === "br") { out.push("\n"); continue; }
    if (SKIP.has(node.nodeName) || hidden(node.attrs)) continue;
    if (original && (node.nodeName === "blockquote" || node.attrs?.some(({ name, value }) =>
      ["class", "id"].includes(name) && /\b(?:gmail_quote|gmail_signature|moz-signature|divRplyFwdMsg|yahoo_quoted|signature)\b/i.test(value)))) continue;
    const block = BLOCK.has(node.nodeName);
    if (block) { out.push("\n"); left.push("\n"); }
    if (node.nodeName === "td" || node.nodeName === "th") left.push(" ");
    for (const child of (node.childNodes ?? []).toReversed()) left.push(child);
  }
  return out.join("");
}

/** A text as whoever reads it would copy it: without accents, spaces, capitals or what is not seen in the middle. */
export const bare = (text) => text.normalize("NFKD").replace(/[\p{M}\p{C}\p{Z}\s\p{Default_Ignorable_Code_Point}]+/gu, "").toLowerCase();
/**
 * Looks for the key of a mailbox in a letter, and for whatever else opens something, `more`: in bytes as they came or in a text that is going to be given. In a text it is found as whoever reads it
 * would copy it: without accents, spaces, capitals or what is not seen in the middle, and also when the text still has something of a page in it.
 */
export function holds(key, more = []) {
  // Each thing is looked at alone: a letter does not hold back the next one. What to look for is made once, because some keys have more than a thousand characters.
  const all = [key, ...more].map((one) => [lookFor(one).found, lookFor(bare(one)).found]), bytes = (one) => Buffer.from(one).toString("latin1").toLowerCase();
  const same = (one) => { const text = bytes(one); return all.some(([found]) => found(text)); }, copied = (one) => { const text = bytes(bare(one)); return all.some(([, found]) => found(text)); };
  return (one) => same(one) || typeof one === "string" && (copied(one) || /[&<]/.test(one) && copied(textOf(one)));
}

/** What is given of who wrote a letter and of its subject, to look for a key in it: each thing, and each one followed by the next, because a key can be cut between two. */
export const headed = ({ name, address }, subject) => [subject, name, address, [name, address, subject].join(" "), [name, subject].join(" ")];
/** How far ahead of this clock the one of a provider can be. A letter with a later date did not come these days, whatever it says, and is left out of what has. */
export const AHEAD = 5 * 60_000;

/**
 * The text of a letter: where it comes from (`plain`, or `html` when it was a page), and whether there is more in the mailbox.
 * Null when `has` finds the key in it, looking before it is cut to what is given.
 */
export function readable(bytes, { type, charset, truncated, has, original = false }) {
  // Where the mail was cut, the last word is only half of one, and it could be half a key.
  const raw = decoded(bytes, charset), all = (type === "text/html" ? textOf(raw, original) : raw).replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, "").replace(UNSEEN, "")
    .replace(/[^\S\n]+/gu, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n"), end = all.slice(-256);
  const text = (all.slice(0, -256) + (truncated ? end.replace(/\S*$/, "") : end)).trim();
  if (has?.(text)) return null;
  return { origin: type === "text/html" ? "html" : "plain", truncated: truncated || text.length > TEXT, body: start(text, TEXT) };
}

const IDENTIFIER = /^<[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+>$/;
/**
 * With what a reply is tied to its letter, `{ id, references }`, or null: only one author, who is the `address` that is shown, and only one good identifier.
 * `headers`, the ones of the letter in one line each, `[name, value]`.
 */
export function threadOf(address, headers) {
  const values = (name) => headers.filter(([one]) => one.trim().toLowerCase() === name).map(([, value]) => value.trim()), [author, ...others] = values("from"), [id, ...ids] = values("message-id");
  if (!address || address !== lineOf(address, 254) || !author || others.length || author !== address && !(/^[^<>@,]*<[^<>]+>$/.test(author) && author.endsWith("<" + address + ">")) || !id || ids.length || id.length > 254 || !IDENTIFIER.test(id)) return null;
  return { id, references: values("references").join(" ").split(/\s+/).filter((one) => IDENTIFIER.test(one) && one.length <= 254).slice(-20) };
}

/** One header `Authentication-Results` (RFC 8601): who writes it and each result, `{ method, result, props }`. What is between quotes or in a comment is not a result. */
export function resultsOf(value) {
  const parts = [[""]];
  let quoted = false, depth = 0;
  for (let i = 0; i < value.length; i++) {
    const letter = value[i], part = parts.at(-1);
    if (letter === "\\" && (quoted || depth)) { i++; if (quoted) part[part.length - 1] += value[i] ?? ""; continue; }
    if (letter === '"' && !depth) quoted = !quoted;
    else if (quoted) part[part.length - 1] += /\s/.test(letter) ? "_" : letter;
    else if (letter === "(") depth++;
    else if (letter === ")") depth = Math.max(0, depth - 1);
    else if (depth) continue;
    else if (letter === ";") parts.push([""]);
    else if (/\s/.test(letter)) part.push("");
    else part[part.length - 1] += letter;
  }
  const [[...who], ...rest] = parts.map((part) => part.filter(Boolean));
  return { by: (who[0] ?? "").toLowerCase(), results: quoted || depth ? [] : rest.filter(({ length }) => length).map(([first, ...props]) => {
    const [method, result = ""] = first.toLowerCase().split("=");
    return { method: method.split("/")[0], result, props: Object.fromEntries(props.map((one) => { const at = one.indexOf("="); return [one.slice(0, at).toLowerCase(), one.slice(at + 1).toLowerCase()]; })) };
  }) };
}
/**
 * Whether the server that received a letter saw a valid signature of whoever says to have written it: `passed`, with `signed_by`; `failed`, or `unknown`.
 * Only what that server wrote counts. Anybody can write a header like it in their own letter, and it is under the true one.
 * Without `receiver`, nobody knows yet how that server calls itself, and nothing is believed.
 */
export function senderCheck(address, headers, receiver) {
  const lines = (headers?.toString("latin1") ?? "").replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).filter((line) => /^authentication-results\s*:/i.test(line));
  const own = lines.map((line) => resultsOf(line.slice(line.indexOf(":") + 1))).find(({ by }) => receiver && by === receiver.toLowerCase()), domain = String(address ?? "").toLowerCase().split("@").at(-1);
  if (!own || !domain || !String(address).includes("@")) return { sender_check: "unknown", signed_by: null };
  const signers = own.results.filter(({ method, result }) => method === "dkim" && result === "pass").map(({ props }) => props["header.d"] ?? props["header.i"]?.split("@").at(-1) ?? "");
  // Whoever has a name signs for the ones under it, and never the other way round: under a shared name each one is of somebody else.
  const signed_by = signers.find((one) => one.includes(".") && (domain === one || domain.endsWith("." + one))) ?? null;
  if (signed_by) return { sender_check: "passed", signed_by };
  return { sender_check: own.results.some(({ method, result }) => ["dkim", "dmarc"].includes(method) && result === "fail") ? "failed" : "unknown", signed_by: null };
}
