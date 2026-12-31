// Finds the rows of an answer that is written for an agent, as the card says (docs/contracts/oiksys-outside-mcp-v1.md, «An answer in prose»). Whoever wrote a
// message or the topic of a place could write lines like the ones of the program. So nothing is guessed: what is not laid out as the card says is not read.
const LONGEST = 1000;
/** The pieces of a template and the names of its blanks: «#{name} ({id})» is `["#", " (", ")"]` and `["name", "id"]`. */
export const piecesOf = (template) => { const parts = template.split(/\{([a-z]*)\}/); return { fixed: parts.filter((_, n) => n % 2 === 0), blanks: parts.filter((_, n) => n % 2) }; };

/** What a line has in the blanks of a template, or null. It is looked at from its end: a name, that a person wrote, is in the first blank, and what the program adds comes after it. */
function filledIn({ fixed, blanks }, line) {
  const found = {}, keep = (name, value) => { if (name) found[name] = value.trim(); return value.trim() !== ""; };
  let rest = line.trimEnd();
  if (rest.length > LONGEST || !rest.startsWith(fixed[0]) || !rest.endsWith(fixed.at(-1))) return null;
  if (!blanks.length) return rest === fixed[0] ? found : null;
  rest = rest.slice(0, rest.length - fixed.at(-1).length);
  for (let n = blanks.length - 1; n > 0; n--) {
    const at = rest.lastIndexOf(fixed[n]);
    if (at < 0 || !keep(blanks[n], rest.slice(at + fixed[n].length))) return null;
    rest = rest.slice(0, at);
  }
  return rest.startsWith(fixed[0]) && keep(blanks[0], rest.slice(fixed[0].length)) ? found : null;
}

/** How an answer is laid out, for whoever has to correct its card, without anything that somebody wrote: only the words that the card already has are left, and the rest are x and 0. */
export function layoutOf(text, { row = [], then = [], before = [], count = [], more = "", also = [] } = {}) {
  const known = new Set([...row, ...then, ...before, ...count, ...also, more].join(" ").replace(/\{[a-z]*\}/g, " ").match(/[A-Za-z]+/g));
  return String(text).slice(0, 4000).split("\n").slice(0, 12).map((line) => line.slice(0, 120).replace(/[^\x20-\x7e]/gu, "x").replace(/[A-Za-z]+/g, (word) => (known.has(word) ? word : "x".repeat(word.length))).replace(/\d/g, "0"));
}

/**
 * @param {{ row: string[], then?: string[], before?: string[], count?: string[], more?: string, quoted?: string, also?: string[] }} how the `prose` of a card
 * @returns {(text: unknown) => { rows: object[], more: boolean } | null} null: it is not laid out like this
 */
export function proseReader({ row, then = [], before = [], count = [], more = null, quoted = null, also = [] }) {
  const [heads, under, first, counts] = [row, then, before, count].map((all) => all.map(piecesOf));
  const oneOf = (templates, line) => { for (const one of templates) { const found = filledIn(one, line); if (found) return found; } return null; };
  /** The row that begins in this line, with the lines that it always has under it, or null. */
  const rowAt = (lines, at) => {
    const found = [oneOf(heads, lines[at]), ...under.map((one, n) => filledIn(one, lines[at + n + 1] ?? ""))];
    return found.every(Boolean) ? Object.assign({}, ...found) : null;
  };
  /** Each line that somebody typed has the mark of the program in front. A line without it is of the program, and has to be one that is known. */
  function marked(lines) {
    const rows = [];
    let begun = false;
    for (let at = 0; at < lines.length; at++) {
      const line = lines[at], typed = line.startsWith(quoted) ? line.slice(quoted.length) : line.trimEnd() === quoted.trimEnd() ? "" : also.some((one) => line.startsWith(one)) ? line : null;
      if (!line.trim()) continue;
      if (typed !== null && rows.length) { rows.at(-1).text.push(typed); continue; }
      const found = typed === null && rowAt(lines, at);
      if (found) { rows.push({ ...found, text: [] }); at += under.length; } else if (rows.length || !oneOf(first, line)) return null;
      begun = true;
    }
    return begun ? { rows: rows.map((one) => ({ ...one, text: one.text.join("\n") })), more: false } : null;
  }
  /** What a person typed has no mark here, but the program says first how many rows there are. With one more or one less, some row is not of the program. */
  function counted(lines) {
    const start = lines.findIndex((line) => line.trim()), said = start < 0 ? null : oneOf(counts, lines[start]), rows = [];
    let last = start;
    for (let at = start + 1; said && at < lines.length; at++) { const found = rowAt(lines, at); if (found) { rows.push(found); last = at += under.length; } }
    return said && String(rows.length) === said.count ? { rows, more: more !== null && lines.slice(last + 1).some((line) => line.startsWith(more)) } : null;
  }
  // Only at «\n», as the program does: a sign that looks like the end of a line may be in what somebody typed, without its mark.
  return (text) => (typeof text !== "string" ? null : (quoted ? marked : counted)(text.split("\n")));
}
