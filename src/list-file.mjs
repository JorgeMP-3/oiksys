// A list that somebody writes in a spreadsheet and saves as CSV, read as its rows (docs/contracts/oiksys-lists-v1.md). In Spanish a spreadsheet
// writes it with semicolons and some without UTF-8, so neither the separator nor the letters are asked of anybody: they are looked at here.
import { bare } from "./characters.mjs";

export const LIST_BYTES = 1_000_000, LIST_ROWS = 1000;

// Letters and signs of UTF-8. In the letters of Windows they would be «Ã³» or «â€™», which nobody writes.
const TWO_WAYS = /((?:\xc3[\x80-\xbf]|\xc2[\xa0-\xbf]|\xe2\x80[\x80-\xbf])+)/;
/**
 * The text of the file, or null when it is no text: the book of a spreadsheet, saved as it is. Whoever corrects on the server one that a
 * spreadsheet wrote leaves both ways of writing the letters in it.
 */
function decoded(bytes) {
  if (bytes.includes(0)) return null;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return Buffer.from(bytes).toString("latin1").split(TWO_WAYS).map((part, at) => new TextDecoder(at % 2 ? "utf-8" : "windows-1252").decode(Buffer.from(part, "latin1"))).join(""); }
}

/** The cells of each row. An open quote takes the rest of the file, so it is told apart: `open`, the row where it begins. */
function table(text, separator) {
  const rows = [];
  let row = [], cell = "", quoted = false, open = 0;
  const next = () => { row.push(cell); cell = ""; }, end = () => { next(); rows.push(row); row = []; };
  for (let at = 0; at < text.length; at++) {
    const sign = text[at];
    if (quoted) {
      if (sign !== '"') cell += sign;
      else if (text[at + 1] === '"') { cell += sign; at++; }
      else quoted = false;
    } else if (sign === '"' && !cell) { quoted = true; open = rows.length + 1; }
    else if (sign === separator) next();
    else if (sign === "\n" || sign === "\r") { if (sign === "\r" && text[at + 1] === "\n") at++; end(); }
    else cell += sign;
  }
  if (cell || row.length) end();
  return { rows, open: quoted ? open : null };
}

const separatorOf = (line) => [";", ",", "\t"].map((sign) => [line.split(sign).length, sign]).sort(([a], [b]) => b - a)[0][1];
const heading = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * @param {Buffer} bytes
 * @param {Record<string, string[]>} columns  how each column may be called, the usual name first
 * @param {string[]} needed  the columns without which there is no list
 * @returns {{ rows: { line: number, values: Record<string, string> }[], wrong: { line: number, code: string, word?: string }[] }}
 *   `line`: the row, as a spreadsheet numbers it
 */
export function readList(bytes, columns, needed) {
  const none = (code, line = 1, word) => ({ rows: [], wrong: [{ line, code, ...(word === undefined ? {} : { word }) }] });
  if (bytes.length > LIST_BYTES) return none("too_long");
  const text = decoded(bytes);
  if (text === null) return none("not_csv");
  const { rows: all, open } = table(text, separatorOf(text.trimStart().split(/[\r\n]/, 1)[0]));
  if (open) return none("open_quote", open);
  const rows = all.map((cells, at) => ({ line: at + 1, cells: cells.map((cell) => bare(cell).normalize("NFC").trim()) })).filter(({ cells }) => cells.some(Boolean));
  if (!rows.length) return none("empty");
  if (rows.length > LIST_ROWS + 1) return none("too_long");
  const [{ line, cells: names }, ...rest] = rows, fields = names.map((name) => Object.keys(columns).find((field) => columns[field].some((one) => heading(one) === heading(name))) ?? null);
  // Without one name that is known, what is missing is the whole line, not a column.
  if (!fields.some(Boolean)) return none("no_headings", line, names.find(Boolean));
  const wrong = [];
  names.forEach((name, at) => {
    if (name && !fields[at]) wrong.push({ line, code: "column", word: name });
    else if (fields[at] && fields.indexOf(fields[at]) !== at) wrong.push({ line, code: "column_twice", word: name });
  });
  for (const field of needed) if (!fields.includes(field)) wrong.push({ line, code: "column_missing", word: columns[field][0] });
  if (wrong.length) return { rows: [], wrong };
  const read = rest.map(({ line: at, cells }) => {
    const extra = cells.find((cell, place) => cell && !fields[place]);
    if (extra) wrong.push({ line: at, code: "extra", word: extra });
    return { line: at, values: Object.fromEntries(Object.keys(columns).map((field) => [field, cells[fields.indexOf(field)] ?? ""])) };
  });
  if (!read.length) return none("empty");
  return { rows: read, wrong };
}
