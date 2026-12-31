// Finds the rows of an answer that is written for an agent, as the card says (docs/contracts/oiksys-outside-mcp-v1.md, «An answer in prose»). Whoever wrote a
// message or the topic of a place could write lines like the ones of the program. So nothing is guessed: what is not laid out as the card says is not read.
const LONGEST = 1000;
/** The pieces of a template and its blanks, with how each one has to begin: «#{name} ({id:C})» is `["#", " (", ")"]`, and `name` and `id`, that begins with a C. */
export const piecesOf = (template) => {
  const parts = template.split(/\{([a-z]*(?::[A-Za-z0-9]+)?)\}/);
  return { fixed: parts.filter((_, n) => n % 2 === 0), blanks: parts.filter((_, n) => n % 2).map((blank) => { const [name, begins = ""] = blank.split(":"); return { name, begins }; }) };
};

/** What a line has in the blanks of a template, or null. It is looked at from its end: a name, that a person wrote, is in the first blank, and what the program adds comes after it.
 *  So a blank that is not the first has no bracket: with one, a part of the name would be taken for what the program adds. */
function filledIn({ fixed, blanks }, line) {
  const found = {}, keep = ({ name, begins }, value) => { if (name) found[name] = value.trim(); return value.trim() !== "" && value.trim().startsWith(begins); };
  let rest = line.trimEnd();
  if (rest.length > LONGEST || !rest.startsWith(fixed[0]) || !rest.endsWith(fixed.at(-1))) return null;
  if (!blanks.length) return rest === fixed[0] ? found : null;
  rest = rest.slice(0, rest.length - fixed.at(-1).length);
  for (let n = blanks.length - 1; n > 0; n--) {
    const at = rest.lastIndexOf(fixed[n]);
    if (at < 0 || /[<>()]/.test(rest.slice(at + fixed[n].length)) || !keep(blanks[n], rest.slice(at + fixed[n].length))) return null;
    rest = rest.slice(0, at);
  }
  // Somebody may have a name that is blank. Then there is none, and what comes after it is not their name.
  if (blanks.length > 1 && rest.trimEnd() === fixed[0].trimEnd()) return blanks[0].name ? { ...found, [blanks[0].name]: null } : found;
  return rest.startsWith(fixed[0]) && keep(blanks[0], rest.slice(fixed[0].length)) ? found : null;
}

/** A text without anything that somebody wrote: only the words that are known are left, and the rest are x and 0. */
export const covered = (text, known = () => false) => String(text).replace(/[^\x20-\x7e]/gu, "x").replace(/[A-Za-z]+/g, (word) => (known(word) ? word : "x".repeat(word.length))).replace(/\d/g, "0");
/** The words with which programs lay out an answer. Without them a covered line does not say what has to be written in the card. A person may use one too, and alone it says nothing of what they wrote. */
const LAID = new Set(("archived attachment attachments author bot channel channels created cursor deleted display edited file files id latest message messages name permalink posted posts private public reaction reactions replied replies reply "
  + "retrieved returned sender sent showing thread time timestamp topic ts type updated user username written wrote at by from in of on to").split(" "));
/** How an answer is laid out, for whoever has to correct its card. The words that are known are the ones of the card and those. What has the mark of what somebody typed is covered whole. */
export function layoutOf(text, { row = [], then = [], before = [], count = [], more = "", end = [], none = "", also = [], quoted = null } = {}) {
  const own = new Set([...row, ...then, ...before, ...count, ...also, ...[end].flat(), more, none].join(" ").replace(/\{[^}]*\}/g, " ").match(/[A-Za-z]+/g)), known = (word) => own.has(word) || LAID.has(word.toLowerCase());
  return String(text).slice(0, 4000).split("\n").slice(0, 12).map((line) => covered(line.slice(0, 120), quoted && line.startsWith(quoted.trimEnd()) ? undefined : known));
}

/**
 * @param {{ row: string[], then?: string[], before?: string[], count?: string[], more?: string, end?: string | string[], none?: string, quoted?: string, also?: string[] }} how the `prose` of a card
 * @returns {(text: unknown) => { rows: object[], more: boolean, next?: string | null } | { wrong: object } | null} null: it is not laid out like this. `more`: the program did not say that this is all; `next`, what it gives to ask for the rest;
 *   `added`, in a row, that the program says something more of it; `wrong`, how many rows it says that there are, how many were found and how many of the lines that are under them
 */
export function proseReader({ row, then = [], before = [], count = [], more = null, end = [], none = null, quoted = null, also = [] }) {
  const [heads, under, first, counts, rest] = [row, then, before, count, more ? [more] : []].map((all) => all.map(piecesOf));
  const oneOf = (templates, line) => { for (const one of templates) { const found = filledIn(one, line); if (found) return found; } return null; }, begins = (all, line) => all.some((one) => line.startsWith(one));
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
      const line = lines[at], typed = line.startsWith(quoted) ? line.slice(quoted.length) : line.trimEnd() === quoted.trimEnd() ? "" : null;
      if (!line.trim()) continue;
      if (typed !== null && rows.length) { rows.at(-1).text.push(typed); continue; }
      // Not with the words of the person: they could have typed the same line.
      if (typed === null && rows.length && begins(also, line)) { rows.at(-1).added = true; continue; }
      const found = typed === null && rowAt(lines, at);
      if (found) { rows.push({ ...found, text: [], added: false }); at += under.length; } else if (rows.length || !oneOf(first, line)) return null;
      begun = true;
    }
    return begun ? { rows: rows.map((one) => ({ ...one, text: one.text.join("\n") })), more: false } : null;
  }
  /** What a person typed has no mark here, but the program says first how many rows there are. With one more or one less, of a row or of a line under it, some is not of the program. */
  function counted(lines) {
    const start = lines.findIndex((line) => line.trim()), said = start < 0 ? null : oneOf(counts, lines[start]), rows = [];
    for (let at = start + 1; at < lines.length; at++) { const found = rowAt(lines, at); if (found) { rows.push(found); at += under.length; } }
    if (!said) return none && !rows.length && lines[start]?.startsWith(none) ? { rows, next: null, more: false } : null;
    // A row that is written in another way is not found, and then one that somebody typed would make the count right: the lines under them have to be as many too.
    const below = under.map((one) => lines.filter((line) => filledIn(one, line)).length);
    if (String(rows.length) !== said.count || below.some((many) => many !== rows.length)) return { wrong: { said: Number(said.count) || 0, rows: rows.length, under: below } };
    // Only the last line says it, that nobody typed. If neither it nor the first one says that this is all, there may be more.
    const last = lines.findLast((line) => line.trim()), next = oneOf(rest, last)?.next ?? null;
    return { rows, next, more: next !== null || said.total !== said.count && !begins([end].flat(), last) };
  }
  // Only at «\n», as the program does: a sign that looks like the end of a line may be in what somebody typed, without its mark.
  return (text) => (typeof text !== "string" ? null : (quoted ? marked : counted)(text.split("\n")));
}
