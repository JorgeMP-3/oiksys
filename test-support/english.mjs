// Reads what a developer reads in a file of code (its name, its comments, the names it declares, its test names and the
// messages of its assertions) and says which of it is in Spanish or points at an issue of the previous repository.
import path from "node:path";
import english from "an-array-of-english-words/index.json" with { type: "json" };
import spanish from "an-array-of-spanish-words/index.json" with { type: "json" };
import ts from "typescript";

const list = (text) => new Set(text.split(" "));
const ENGLISH = new Set(english);
// A name of the code may leave the tilde out: `contraseña` and `contrasena` are the same word here.
const SPANISH = new Set(spanish.flatMap((word) => word.includes("ñ") ? [word, word.replaceAll("ñ", "n")] : word));
// Loans and rare words that the English dictionary has, and that in this code are only ever Spanish.
for (const word of list("alto ancho antes aviso avisos campana campo campos cerrado clave claves cuatro dato datos fila hora horas hoy interruptor largo leer madre mano mes padre primero tres ultimo"))
  ENGLISH.delete(word);
// Small words decide most sentences. Some are in the dictionaries of both languages («de», «el», «one»): here each
// counts for the language it belongs to. «No», «me» and «a» belong to both and count for neither.
const SMALL_SPANISH = list("al como con cuando de del el en es la las lo los mas nunca para por que se si sin solo su sus un una y ya");
const SMALL_ENGLISH = list("after an and are as at be before but by do does each every for from goes has if in into is it its never not nothing of on one only or over so than that the this to under when who with without");
const NEUTRAL = list("a me no");

// Without accents, as the dictionary is written; the ñ is a letter of its own and stays.
const plain = (word) => word.toLowerCase().normalize("NFD").replaceAll("n\u0303", "ñ").replace(/\p{M}/gu, "");
// «ES modules», «LA region»: short capitals inside a sentence are an acronym.
const isAcronym = (word, text) => /^\p{Lu}{2,4}$/u.test(word) && /\p{Ll}/u.test(text);
// Quoted text, code between backticks, addresses, routes, settings and dotted names are not prose.
const prose = (text) => text.replace(/«[^»]*»|“[^”]*”|"[^"\n]*"|`[^`]*`/g, " ").replace(/\S*[/_@=:<>{}$#.][\w/_@=:<>{}$#*.…-]+\S*/g, " ");

/** The Spanish words of a sentence when they are at least as many as the English ones or three go together; none otherwise. */
export function spanishText(text, allowed = new Set()) {
  const found = []; let other = 0, together = 0, most = 0;
  for (const word of prose(text).match(/\p{L}+/gu) ?? []) {
    const w = plain(word);
    if (NEUTRAL.has(w) || allowed.has(w) || (w.length === 1 && w !== "y") || isAcronym(word, text)) continue;
    if (SMALL_SPANISH.has(w) || /[áéíóúñ]/i.test(word) || (SPANISH.has(w) && !ENGLISH.has(w))) { found.push(word); most = Math.max(most, ++together); }
    else { together = 0; if (SMALL_ENGLISH.has(w) || (ENGLISH.has(w) && !SPANISH.has(w))) other++; }
  }
  return found.length >= other || most >= 3 ? found : [];
}

/** The Spanish words inside a name of the code: `tareasDe`, `MAX_AVISOS`, `alta-invitada`. A word of both languages passes. */
export function spanishName(name, allowed = new Set()) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").match(/\p{L}{3,}/gu) ?? [];
  return words.filter((word) => { const w = plain(word); return !allowed.has(w) && (/[áéíóúñ]/i.test(word) || (SPANISH.has(w) && !ENGLISH.has(w))); });
}

/** An issue of the previous repository: `oiksys-app#123`, or a number alone. Those of this one go with their whole address. A
 *  number that starts with zero is a colour; any other colour of digits only, `#222`, goes between backticks. */
export const oldIssue = (text) => text.replace(/`[^`]*`/g, " ").match(/(?<![\w&/#-])([\w-]+#\d+|#[1-9]\d{1,3})\b/)?.[0] ?? null;

const SCRIPT = { ".js": ts.ScriptKind.JS, ".mjs": ts.ScriptKind.JS, ".jsx": ts.ScriptKind.JSX, ".ts": ts.ScriptKind.TS, ".tsx": ts.ScriptKind.TSX };
// The other languages: only their comments and, in Python, the names that start a line.
const COMMENTS = {
  ".css": /\/\*([\s\S]*?)\*\//g, ".html": /<!--([\s\S]*?)-->/g, ".sql": /--(.*)$/gm,
  ".sh": /(?:^|\s)#(?!!)(.*)$/gm, ".py": /(?:^|\s)#(?!!)(.*)$|"""([\s\S]*?)"""/gm,
};
export const isCode = (file) => path.extname(file) in SCRIPT || path.extname(file) in COMMENTS;

/** Every piece a developer reads in a file: `{ kind, line, text }`. */
export function pieces(file, source) {
  const found = [{ kind: "file", line: 1, text: path.basename(file).split(".")[0] }], ext = path.extname(file);
  const lineAt = (at) => source.slice(0, at).split("\n").length;
  if (ext in SCRIPT) script(file, source, SCRIPT[ext], found);
  else {
    for (const match of source.matchAll(COMMENTS[ext])) found.push({ kind: "comment", line: lineAt(match.index), text: match[1] ?? match[2] ?? "" });
    if (ext === ".py") for (const match of source.matchAll(/^\s*(?:(?:async\s+)?def|class)\s+(\w+)|^\s*(\w+)\s*(?::[^=\n]+)?=(?!=)/gm))
      found.push({ kind: "name", line: lineAt(match.index), text: match[1] ?? match[2] });
  }
  return found;
}

// Where the message of an assertion goes: `ok(value, message)`, `equal(actual, expected, message)`.
const messageAt = (method) => method === "fail" ? 0 : /^(ok|ifError|(does)?(not)?(throws|rejects|Throw|Reject))$/i.test(method) ? 1 : 2;

function script(file, source, kind, found) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
  const lineOf = (at) => tree.getLineAndCharacterOfPosition(at).line + 1;
  const add = (kind, node, text) => found.push({ kind, line: lineOf(node.getStart()), text });
  const tests = new Set(tree.statements.filter((n) => ts.isImportDeclaration(n) && n.moduleSpecifier.text === "node:test")
    .flatMap((n) => [n.importClause?.name, ...(n.importClause?.namedBindings?.elements ?? []).map((x) => x.name)]).filter(Boolean).map((x) => x.text));
  const joins = (node) => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;
  const words = (node) => ts.isStringLiteralLike(node) ? node.text
    : ts.isParenthesizedExpression(node) ? words(node.expression)
    : joins(node) ? [node.left, node.right].map((side) => words(side) ?? "…").join("").replace(/^…+$/, "") || null
    : ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map((span) => `…${span.literal.text}`).join("") : null;
  const call = (node) => {
    const target = node.expression, method = ts.isPropertyAccessExpression(target) ? target.name.text : null;
    const root = method ? target.expression.getText() : ts.isIdentifier(target) ? target.text : "";
    if (tests.has(root) || (method === "test" && root === "t")) { const text = node.arguments[0] && words(node.arguments[0]); if (text) add("test", node, text); }
    if (method && root === "assert") for (const last of node.arguments.slice(messageAt(method))) { const text = words(last); if (text) add("message", last, text); }
  };
  // A name taken as it comes, `import { leer }` or `const { leer } = …`, was chosen elsewhere and is checked there. The same
  // for the fields and methods of an object written in place: they imitate a contract or a class of another file.
  const chosen = (node) => ts.isImportSpecifier(node) ? !!node.propertyName
    : ts.isBindingElement(node) ? !!node.propertyName || !!node.dotDotDotToken || ts.isArrayBindingPattern(node.parent)
    : ts.isVariableDeclaration(node) || ts.isParameter(node) || (ts.isFunctionLike(node) && !ts.isObjectLiteralExpression(node.parent)) || ts.isClassLike(node) || ts.isImportClause(node)
      || ts.isNamespaceImport(node) || ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node);
  let block = null;           // consecutive lines of `//` are one comment
  const comments = (from, to) => {
    for (const match of source.slice(from, to).matchAll(/\/\*([\s\S]*?)\*\/|\/\/(.*)|\n[ \t]*\n/g)) {
      const at = from + match.index, line = lineOf(at), alone = !source.slice(source.lastIndexOf("\n", at - 1) + 1, at).trim();
      if (match[2] !== undefined && alone && block && line === block.last + 1) { block.text += `\n${match[2]}`; block.last = line; continue; }
      block = null; const text = match[1] ?? match[2]; if (text === undefined) continue;
      const piece = { kind: "comment", line, last: line, text }; found.push(piece); if (match[2] !== undefined && alone) block = piece;
    }
  };
  (function walk(node) {
    const children = node.getChildren(tree).filter((n) => n.kind < ts.SyntaxKind.FirstJSDocNode || n.kind > ts.SyntaxKind.LastJSDocNode);
    if (!children.length && node.kind !== ts.SyntaxKind.JsxText) comments(node.pos, node.getStart(tree, false));
    if (ts.isCallExpression(node)) call(node);
    else if (chosen(node) && node.name && ts.isIdentifier(node.name)) add("name", node.name, node.name.text);
    children.forEach(walk);
  })(tree);
  found.sort((a, b) => a.line - b.line);
}

/** What is wrong in a file, one line each. */
export function review(file, source, allowed) {
  return pieces(file, source).flatMap(({ kind, line, text }) => {
    const words = kind === "name" || kind === "file" ? spanishName(text, allowed) : spanishText(text, allowed);
    const issue = kind === "comment" || kind === "test" ? oldIssue(text) : null, what = text.trim().replace(/\s+/g, " ").slice(0, 100);
    return [...(words.length ? [`${file}:${line} ${kind} in Spanish (${[...new Set(words)].slice(0, 5).join(", ")}): ${what}`] : []),
      ...(issue ? [`${file}:${line} ${kind} that points at ${issue}: ${what}`] : [])];
  });
}
