// A list as a spreadsheet saves it: whoever writes it chooses neither the separator nor the letters.
import assert from "node:assert/strict";
import test from "node:test";
import { LIST_BYTES, LIST_ROWS, readList } from "../src/list-file.mjs";

const COLUMNS = { name: ["Cliente", "Nombre"], phone: ["Teléfono"] };
const read = (bytes, needed = ["name"]) => readList(typeof bytes === "string" ? Buffer.from(bytes) : bytes, COLUMNS, needed);
const values = (bytes) => read(bytes).rows.map((row) => [row.line, row.values.name, row.values.phone]);

test("the same list gives the same rows with semicolons, commas or tabs, and in the two ways of writing the letters", () => {
  const rows = [[2, "Óptica Peña", "600 111 222"], [3, "L’Olla €", ""]], text = (sign) => `Cliente${sign}Teléfono\r\nÓptica Peña${sign}600 111 222\r\nL’Olla €${sign}\r\n`;
  for (const sign of [";", ",", "\t"]) assert.deepEqual(values(text(sign)), rows, JSON.stringify(sign));
  assert.deepEqual(values("\ufeff" + text(";")), rows, "with the mark that Excel puts at the beginning");
  // Excel in Spanish, «CSV (delimitado por comas)».
  const old = { "Ó": 0xd3, "ñ": 0xf1, "é": 0xe9, "’": 0x92, "€": 0x80 };
  assert.deepEqual(values(Buffer.from([...text(";")].map((sign) => old[sign] ?? sign.charCodeAt(0)))), rows);
  assert.deepEqual(values(text(";").replaceAll("\r\n", "\r")), rows, "an old Mac");
  // Whoever corrects that file on the server writes the new letters in the other way, also inside a line of the old ones.
  const windows = (words) => Buffer.from([...words].map((sign) => old[sign] ?? sign.charCodeAt(0)));
  assert.deepEqual(values(Buffer.concat([windows("Cliente;Teléfono\r\nÓptica Pe"), Buffer.from("ña y Bar «Olé»"), windows(";1\r\nCafÉ»;2\r\n"), Buffer.from("L’Olla €;\n").subarray(0, 8), windows(" €;\r\n")])),
    [[2, "Óptica Peña y Bar «Olé»", "1"], [3, "CafÉ»", "2"], [4, "L’Olla €", ""]]);
});

test("a cell with quotes keeps what is inside, and an empty row counts for the number of the others", () => {
  assert.deepEqual(values('Cliente;Teléfono\n"Ruiz; e hijos, S.L.";1\n;\n\nBar "Luna";2\n"Casa ""Pepa""";3'),
    [[2, "Ruiz; e hijos, S.L.", "1"], [5, 'Bar "Luna"', "2"], [6, 'Casa "Pepa"', "3"]]);
  // A space that a web leaves and a sign that nobody sees would make of the same client another one.
  assert.deepEqual(values("teléfono;NOMBRE\n1;\u00a0Bar\u00a0 Luna\u200b "), [[2, "Bar Luna", "1"]]);
});

test("what is not a list says why, with its line and its word, and gives no row", () => {
  const wrong = (bytes, needed) => { const { rows, wrong: found } = read(bytes, needed); assert.deepEqual(rows, []); return found; };
  assert.deepEqual(wrong(Buffer.from("PK\u0003\u0004\0\0")), [{ line: 1, code: "not_csv" }]);
  assert.deepEqual(wrong(""), [{ line: 1, code: "empty" }]);
  assert.deepEqual(wrong("Cliente;Teléfono\n;\n"), [{ line: 1, code: "empty" }]);
  assert.deepEqual(wrong("Bar Luna;600"), [{ line: 1, code: "no_headings", word: "Bar Luna" }]);
  assert.deepEqual(wrong("Cliente;Fax;Nombre\na;1;b"), [{ line: 1, code: "column", word: "Fax" }, { line: 1, code: "column_twice", word: "Nombre" }]);
  assert.deepEqual(wrong("Teléfono\n1"), [{ line: 1, code: "column_missing", word: "Cliente" }]);
  assert.deepEqual(wrong('Cliente;Teléfono\na;1\n"b;2\nc;3'), [{ line: 3, code: "open_quote" }]);
  assert.deepEqual(wrong("Cliente\n" + "a\n".repeat(LIST_ROWS + 1)), [{ line: 1, code: "too_long" }]);
  assert.deepEqual(wrong(Buffer.alloc(LIST_BYTES + 1, 97)), [{ line: 1, code: "too_long" }]);
  // A name with the separator inside and no quotes: the rest of it is under no column.
  assert.deepEqual(read("Cliente;Teléfono\nRuiz; hijos; S.L.").wrong, [{ line: 2, code: "extra", word: "S.L." }]);
});
