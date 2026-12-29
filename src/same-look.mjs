/** What a text looks like, to compare two that nobody can tell apart on a screen: without capitals, marks, spaces or invisible
 *  signs, and with the usual Cyrillic and Greek letters as the Latin ones that they look like. It is never shown or kept. */
export const sameLook = value => value.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/gu, "")
  .replace(/[аα]/gu, "a").replace(/в/gu, "b").replace(/с/gu, "c").replace(/[еε]/gu, "e")
  .replace(/н/gu, "h").replace(/[іι]/gu, "i").replace(/ј/gu, "j").replace(/[кκ]/gu, "k")
  .replace(/м/gu, "m").replace(/[оο]/gu, "o").replace(/[рρ]/gu, "p").replace(/ѕ/gu, "s")
  .replace(/т/gu, "t").replace(/[хχ]/gu, "x").replace(/у/gu, "y");
