// Which words a text is looked for by (search-words.js): the same for the box, the portal and the agent of a person.
import assert from "node:assert/strict";
import test from "node:test";
import { fold, namesOf, formsOf, has, mostOf, orderOf, shareOf, wordsOf } from "../public/_frame/v1/search-words.js";

const finds = (query, text) => wordsOf(query).every((word) => has(fold(text), word));

test("of a whole question count the words that say something; alone, all of them count", () => {
  assert.deepEqual(wordsOf("¿Hasta cuándo puedo pedir vacaciones?"), ["pedir", "vacacion"]);
  assert.deepEqual(wordsOf("cómo se reserva la furgoneta"), ["reserva", "furgoneta"]);
  assert.deepEqual([wordsOf("hasta cuándo"), wordsOf("Y"), wordsOf("  "), wordsOf("")], [["hasta", "cuando"], ["y"], [], []]);
  // The signs of a sentence go; what is only signs, and what is part of a word, stays. And the same word twice is one.
  assert.deepEqual(wordsOf("«Catálogo», (.*) C++ 600.000.000 ana@ejemplo.example &"), ["catalogo", "(.*)", "c++", "600.000.000", "ana@ejemplo.example", "&"]);
  assert.deepEqual(wordsOf("factura facturas FACTURA"), ["factura"]);
});

test("a plural finds its singular and the other way round, and everything that the word itself finds", () => {
  for (const [one, many] of [["paquete", "paquetes"], ["vacación", "vacaciones"], ["cartel", "carteles"], ["informe", "informes"], ["nombre", "nombres"], ["mes", "meses"], ["red", "redes"], ["ley", "leyes"], ["álbum", "álbumes"], ["reloj", "relojes"],
    ["base", "bases"], ["menú", "menús"], ["pie", "pies"], ["autobús", "autobuses"], ["banner", "banners"], ["lápiz", "lápices"], ["luz", "luces"], ["enlace", "enlaces"], ["cliente", "clientes"], ["llave", "llaves"]])
    for (const [asked, kept] of [[one, many], [many, one], [one, one], [many, many]]) assert.ok(finds(asked, `Aquí ${kept}.`), `${asked} in ${kept}`);
  // What is left is always the beginning of what was written: nobody stops finding what they found.
  for (const word of ["lunes", "tres", "gas", "Andrés", "análisis", "Flores", "press", "dos", "clases"]) assert.ok(fold(word).startsWith(wordsOf(word)[0]) && wordsOf(word)[0].length > 2, word);
  assert.deepEqual([wordsOf("lunes"), wordsOf("tres"), wordsOf("dos"), wordsOf("press")], [["lunes"], ["tres"], ["dos"], ["press"]]);
  assert.deepEqual([formsOf("luz"), formsOf("luce"), formsOf("z")], [["luz", "luce"], ["luce", "luz"], ["z"]]);
});

test("first what is called as it was written, and last what only has the words in another number", () => {
  const order = orderOf("Los paquetes"), rank = (name, all) => order(fold(name), fold(`${name} ${all ?? ""}`));
  assert.deepEqual([rank("Los paquetes grandes"), rank("Paquetes"), rank("Envíos", "Tres paquetes"), rank("Un paquete"), rank("Envíos", "Un paquete")], [4, 3, 2, 1, 0]);
  assert.equal(orderOf(" ")("paquetes"), 0);
  // It is called so with all the words that count, in any order and number, and first what has no other in its name.
  const named = namesOf("los paquetes de Reyes");
  assert.deepEqual(["Reyes: un paquete", "Paquetes de Reyes", "Los paquetes de Reyes para Nora", "Paquetes"].map((name) => named(fold(name))), [2, 2, 1, 0]);
  // Whoever names the client too: it is in the line under each thing, and something has to be in its own name.
  const hours = namesOf("horario autoescuela"), line = fold("De Autoescuela Timón");
  assert.deepEqual([["Horario", line], ["Primera semana del horario nuevo", line], ["Sergio Calvo", fold("Lleva los horarios de Autoescuela Timón")], ["Cómo paga", line], ["Horario", fold("De Obrador Lumbre")]].map(([name, under]) => hours(fold(name), under)), [2, 1, 0, 0, 0]);
});

test("the second look: first what has more of the question, and with as much, what has it in its name", () => {
  const share = shareOf("cuándo hay que entregar el cartel de reyes"), of = (name, rest = "") => share(fold(name), fold(`${name} ${rest}`));
  const all = [["Entregar el cartel de Reyes"], ["Cartel de Reyes", "Aprobada"], ["Para Nora", "El cartel de Reyes, listo"], ["Carteles", "En rojo"], ["Colores", "En los carteles, fondo crema"], ["Nada", "de eso"]].map((one) => of(...one));
  assert.deepEqual([all, new Set(all).size, all.at(-1)], [all.toSorted((a, b) => b - a), all.length, 0]);
});

test("the word that says most: the client that is named, never a day if there is something else, then the thing and not what is done with it, then the longest", () => {
  assert.equal(mostOf("¿Hasta cuándo puedo pedir Vacaciones?"), "Vacaciones");
  assert.equal(mostOf("se ha estropeado la cafetera"), "cafetera");
  assert.equal(mostOf("sabes si está de vacaciones o vuelve el lunes"), "vacaciones");
  assert.equal(mostOf("teléfono de brizal", ["Cocinas Brizal", "Óptica del Río"]), "brizal");
  assert.equal(mostOf("teléfono de brizal", ["Óptica del Río"]), "teléfono");
  // With one that counts, or with none, everything was looked for already.
  for (const text of ["vacaciones", "cómo son las vacaciones", "hasta cuándo puedo", "paquete paquetes", ""]) assert.equal(mostOf(text), "", text);
});
