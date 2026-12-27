// Whether what is beside the word for the clients agrees with it: «el obra», «la aula», «aulas activos», «y inquilinos».
// The nouns of the tests, said here by hand, so that the rule of client-words.js is not checked against itself.
const STRESSED = ["aula", "área", "agua"], MASCULINE = "los|unos|algunos|ningunos|todos|estos|esos|aquellos|otros|nuevos|muchos|cuántos|varios|el|al|del|un|algún|ningún|este|ese|aquel|otro|nuevo|primer|todo";
const FEMININE = "la|las|una|unas|alguna|algunas|ninguna|esta|estas|esa|esas|aquella|aquellas|otra|otras|nueva|nuevas|primera|muchas|cuántas|varias|toda|todas";

/** @param {{ singular: string, plural: string, gender: "m" | "f" }} noun */
export function disagrees({ singular, plural, gender }) {
  const before = (words, noun) => `(?<!\\p{L})(?:${words}) ${noun}(?!\\p{L})`, any = `(?:${singular}|${plural})`, wrong = [];
  // «Del aula», but «de esta aula» and «las aulas».
  if (gender === "f" && STRESSED.includes(singular)) wrong.push(before(MASCULINE, plural), before("este|ese|aquel|otro|nuevo|primer|todo|la|una|alguna|ninguna", singular));
  else wrong.push(before(gender === "f" ? MASCULINE : FEMININE, any));
  wrong.push(`(?<!\\p{L})${any} \\p{L}+(?:ad|id|iv|uev)${gender === "f" ? "o" : "a"}s?(?!\\p{L})`);
  if (/^h?[ií](?![aeo])/.test(singular)) wrong.push(before("y", any));
  if (/^h?[oó]/.test(singular)) wrong.push(before("o", any));
  const all = new RegExp(wrong.join("|"), "iu");
  return (text) => all.test(text);
}
