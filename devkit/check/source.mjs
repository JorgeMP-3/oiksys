// What check.mjs needs to know of a JS or TS file without a parser: where its strings, regular expressions and comments
// are, and which tests it has. The words of a comment, or of a string that is not the name of a test, prove nothing.

/** The end of a string that opens at `i`, or -1 when it does not close: an apostrophe in the text of a page is not one. */
function stringEnd(t, i) {
  const quote = t[i];
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === "\\") j++;
    else if (t[j] === quote) return j + 1;
    else if (quote === "`" && t[j] === "$" && t[j + 1] === "{") {
      let depth = 1;
      for (j += 2; j < t.length && depth; j++) {
        if ("\"'`".includes(t[j])) j = Math.max(j, stringEnd(t, j) - 1);
        else if (t[j] === "{") depth++;
        else if (t[j] === "}") depth--;
      }
      j--;
    } else if (t[j] === "\n" && quote !== "`") return -1;
  }
  return -1;
}

/** The end of a regular expression that opens at `i`, or -1 when that bar is not one. */
function regexEnd(t, i, before) {
  if (!/(?:^|[(,=:[!&|?{;]|=>|\b(?:return|typeof|case))\s?$/.test(before)) return -1;
  let inClass = false;
  for (let j = i + 1; j < t.length && t[j] !== "\n"; j++) {
    if (t[j] === "\\") j++;
    else if (t[j] === "[") inClass = true;
    else if (t[j] === "]") inClass = false;
    else if (t[j] === "/" && !inClass) return j + 1;
  }
  return -1;
}

/** The text in pieces, in order: `code`, `string`, `regex` and `comment`. */
function pieces(t) {
  const out = [];
  let before = ""; // the code so far, with one space at most between words
  for (let i = 0; i < t.length;) {
    const c = t[i];
    let kind = "code", end = -1;
    if ("\"'`".includes(c)) [kind, end] = ["string", stringEnd(t, i)];
    else if (t.startsWith("//", i)) [kind, end] = ["comment", (t.indexOf("\n", i) + 1 || t.length + 1) - 1];
    else if (t.startsWith("/*", i)) [kind, end] = ["comment", (t.indexOf("*/", i + 2) + 1 || t.length - 1) + 1];
    else if (c === "/") [kind, end] = ["regex", regexEnd(t, i, before)];
    if (end < 0) [kind, end] = ["code", i + 1];
    const text = t.slice(i, end);
    if (kind !== "comment") before = (before + (kind === "code" ? c : '"')).replace(/\s+$/, " ").slice(-16);
    if (kind === "code" && out.at(-1)?.kind === "code") out.at(-1).text += text;
    else out.push({ kind, text });
    i = end;
  }
  return out;
}

/** The code without its comments. The lines keep their number. */
export const stripComments = (t) => pieces(t).map((p) => p.kind !== "comment" ? p.text : p.text.startsWith("//") ? "" : p.text.replace(/[^\n]/g, " ")).join("");

// Nothing after the name, or a function with nothing inside: `, async (t) => {}`, with its options or its time limit.
const EMPTY = /^\s*,?\s*(?:$|(?:\{[^}]*\}\s*,\s*)?(?:async\b\s*)?(?:function\b\s*\w*\s*)?(?:\([^)]*\)|\w+)\s*(?:=>)?\s*\{\s*\}\s*(?:,\s*\w*\s*)?$)/;

/**
 * The tests of a file: `name`, `fullName` (with the `describe` around it) and where the name is in the code without
 * comments. One that is skipped, or has nothing inside, is not a test.
 */
export function testsOf(source) {
  const code = stripComments(source);
  const mask = pieces(code).map((p) => p.kind === "code" ? p.text : p.text.replace(/[^\n]/g, "_")).join("");
  const calls = [...mask.matchAll(/\b(test|it|describe|suite)(?:\s*\.\s*(?:only|concurrent|sequential))?\s*\(\s*(?=_)/g)].flatMap((m) => {
    const start = m.index + m[0].length;
    const end = stringEnd(code, start);
    if (!"\"'`".includes(code[start]) || end < 0) return [];
    let depth = 1, close = end;
    for (; close < mask.length && depth; close++) depth += mask[close] === "(" ? 1 : mask[close] === ")" ? -1 : 0;
    return [{ kind: m[1], name: code.slice(start + 1, end - 1), start, end, close, body: mask.slice(end, close - 1) }];
  });
  const groups = calls.filter((c) => c.kind === "describe" || c.kind === "suite");
  return calls.filter((c) => !groups.includes(c) && !EMPTY.test(c.body)).map((c) => ({
    ...c, fullName: [...groups.filter((g) => g.start < c.start && c.close <= g.close).map((g) => g.name), c.name].join(" "),
  }));
}

/** The code of a test file without comments and without the names of its tests: what the tests do. */
export function testCode(source) {
  const code = stripComments(source);
  return testsOf(source).reduceRight((t, { start, end }) => t.slice(0, start) + '""' + t.slice(end), code);
}
