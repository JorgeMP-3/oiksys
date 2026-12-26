// Which saved answers and which sheets speak about the same thing as a text, by the words they share. Enough for an
// example with a dozen threads, and for the page to offer what is already answered while somebody writes.
const COMMON = new Set(("para que con los las del una uno por como esta este esto esa ese eso hay son sin sobre desde hasta entre cuando donde cual cuales cuanto cuanta "
  + "sigue siguen valiendo vale hoy ahora antes despues semana pasada respuesta pregunta peticion todavia tambien algo nada quiero puedes puedo podemos necesito tengo tiene tienen hacer dime cada mismo misma "
  + "publicar publico piezas pieza usar usarlo voy cortar gracias hola favor bien mejor").split(" "));
export const wordsOf = text => new Set((String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
  .filter(word => !COMMON.has(word)).map(word => word.replace(/(es|s)$/, "")));

// What goes with a number on its line: the sign of a currency or of a share, and the short measures.
const SIGN = "[€$£%‰°]|(?:[mcdk]?m[²³2]?|[mk]?g|[mc]?l|h|min|s|px)(?![\\p{L}\\p{N}])", AFTER = new RegExp(`(\\d)[ \\t]+(?=${SIGN})`, "gu"), BEFORE = /([€$£])[ \t]+(?=\d)/gu;
/**
 * A text as it is drawn: a number and its sign never go on two lines, whoever wrote them. Only what is drawn: what is kept,
 * what is sent and what is written in a form stay as they were written.
 */
export const together = text => (typeof text === "string" ? text.replace(AFTER, "$1\u00a0").replace(BEFORE, "$1\u00a0") : text);

/** Whether a text speaks about the very same thing as a title: it has half of its words. Two words in common are little to say so. */
export const same = (text, title) => {
  const asked = wordsOf(text), own = [...wordsOf(title)];
  return own.length > 0 && own.filter(word => asked.has(word)).length * 2 >= own.length;
};

/** The rows that share the most words with a text, best first. One shared word is little: it takes two, or half of the title. */
export function related(text, rows, say) {
  const asked = wordsOf(text);
  if (!asked.size) return [];
  return rows.map(row => {
    const [title, rest] = say(row), own = wordsOf(title), more = wordsOf(rest);
    const named = [...own].filter(word => asked.has(word)).length, said = [...more].filter(word => asked.has(word) && !own.has(word)).length;
    return { row, score: named * 2 + said, enough: named >= 2 || (named && named * 2 >= own.size) || (named && said >= 1) };
  }).filter(one => one.enough).sort((a, b) => b.score - a.score).map(one => one.row);
}
