// What was last said with a client. Only the portal names the contacts. The provider names the folder, the
// addresses and the time. A name, Reply-To, quoted letter or another message of a thread is never a match.
import { AHEAD, lineOf, readable } from "./letter.mjs";

// Contact local parts are ASCII. Case folding a lookalike such as the Kelvin sign would turn it into a match.
const address = value => typeof value === "string" && /^[!-~]+@[^@\s]+$/u.test(value) ? value.toLowerCase() : "";
export const WEEKS = 4;

/** Leave out standalone greetings, the usual start of a quote and signature separators. Never invent missing words. */
export function beginning(body) {
  const lines = [];
  for (const raw of (body ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^(?:>|--+\s*$|_{4,}|-{2,}\s*(?:original message|mensaje original|forwarded message)|(?:on|el) .*(?:wrote|escribió)\s*:|(?:from|de):\s.*@|(?:sent from|enviado desde) )/iu.test(line)) break;
    if (/^(?:un saludo|saludos(?: cordiales)?|atentamente|best regards|kind regards|regards)[!.,: ]*$/iu.test(line)) break;
    if (!lines.length) {
      const greeting = /^(?:¡?hola|buen[oa]s(?: días| tardes| noches)?|hello|hi)\b/iu.exec(line);
      if (greeting && /^(?:[, ]+\p{Lu}[\p{L}'-]{0,40}){0,2}[!.,: ]*$/u.test(line.slice(greeting[0].length))) continue;
    }
    lines.push(line);
  }
  return lineOf(lines.join(" "), 160);
}

/** Match before asking for the text and again on that very letter. A copy in Sent must also be from this account. */
export async function recentOf({ account, contacts, since, now, has }, envelopes, complete, read) {
  const names = new Map(), mine = address(account);
  for (const { email, name } of contacts) {
    const key = address(email);
    if (key && key !== mine) names.set(key, [...names.get(key) ?? [], name]);
  }
  function who({ sent, at, from, to }) {
    if (!(at >= since && at <= now + AHEAD) || sent && address(from) !== mine) return null;
    const matched = (sent ? to : [from]).flatMap(one => names.get(address(one)) ?? []);
    return matched.length ? [...new Set(matched)] : null;
  }
  const letters = [];
  for (const one of envelopes.filter(who).sort((a, b) => b.at - a.at).slice(0, 5)) {
    const letter = await read(one).catch(error => { if (error.code !== "gone") throw error; return null; });
    const people = letter && who(letter);
    if (!people || one.sent !== letter.sent || one.at !== letter.at || letter.secret) { complete = false; continue; }
    // Only an incoming letter can have a receiving server's verdict. Providers without one cannot vouch for the sender.
    const row = { mine: letter.sent, people, at: new Date(letter.at).toISOString(),
      sender_check: letter.sent ? null : letter.sender_check ?? "unknown", signed_by: letter.sent ? null : letter.signed_by ?? null,
      about: lineOf(letter.subject, 300)?.replace(/^(?:(?:re|rv|fw|fwd)\s*:\s*)+/i, "") || "", text: beginning(letter.text?.body) ?? "", open: letter.open ?? null };
    if (has?.(Object.values(row).join(" "))) { complete = false; continue; }
    letters.push(row);
  }
  return { letters, complete };
}

/** The two providers with a page return the text directly, sometimes just its beginning. No attachment is requested. */
export function preview({ content, html, cut, subject, open }, bytes, has) {
  const body = Buffer.from(content), text = body.length ? readable(body.subarray(0, bytes), { type: html ? "text/html" : "text/plain", charset: "utf-8", truncated: body.length > bytes || cut, has, original: true }) : null;
  if (body.length && !text || [content, subject, open].some(value => typeof value === "string" && has?.(value))) return { secret: true };
  return { text, subject, open };
}
