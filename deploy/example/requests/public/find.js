// Which saved answers a question speaks about, when it is asked as anybody would: in a hurry, without accents or signs,
// with other words than the ones that were saved, and with a letter wrong. It compares words and understands nothing, so
// it says apart which rows fit everything that is asked (`fits`) and which ones only share something. Whoever shows a list
// can show them all. Whoever gives one answer gives it only of the first kind (`theOne`): the measure of a shelf is not
// the answer to which varnish it has.
// The words are the ones of a Spanish question, and none of them is of one company or is read on screen.

const list = (text) => text.trim().split(/\s+/);
const plain = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/€/g, " euros ").toLowerCase();
const END = "o a as an ar amos ado ada ados adas e es en emos aba aban ando ara aria aremos ame adme alo ala arlo arla arme aste aron".split(" ");

/** What goes in any question and does not say what it is about: who speaks, when, please, and the verbs of asking and doing. */
const SAID = new Set([...list(`a al ante bajo con contra de del desde durante e el ella ellas ellos en entre esa esas ese eso esos esta estas este esto estos hasta la las le les lo los me mi mis
  nada ni no nos nosotros o os otra otras otro otros para pero por pues se si sin sobre su sus te ti tu tus u un una unas uno unos y ya yo d x tb tmb
  ahora hoy ayer anoche manana antes despues luego siempre nunca todavia aun tarde pronto mientras semana semanas fin finde lunes martes miercoles jueves viernes sabado domingo
  muy mas menos mucho mucha muchos muchas poco poca bastante casi solo tambien tampoco asi aqui ahi alli bien mal mejor peor igual mismo misma mismos cada todo toda todos todas algo alguien algun alguna alguno ningun ninguna ninguno tal
  cosa cosas tema temas asunto dato datos info informacion duda pregunta respuesta peticion verdad cierto momento rato prisa corre urgente cliente clientes
  hola buenas buenos gracias favor porfa porfi oye oiga mira venga ok eh bueno buena perdona perdon entonces
  nuevo nueva viejo vieja ultimo ultima actual final definitivo definitiva exacto exacta exactamente correcto correcta guardado guardada pendiente pasado pasada
  es era eran fue fueron sera seran seria sea son siendo sido soy somos ser esta estan estamos estoy estaba estaban estar ha han he hay haya habia habra hubo haber
  tengo tiene tienen tienes tenemos tener tenia tenian tendra tuvo va van voy vas vamos iba iban ir hace hacen hacer hacemos hacia hago hecho hizo hara haremos
  puede pueden puedo puedes podemos poder podria podriamos quiere quieren quiero queremos querer queria debe deben debo deber deberia deberian debemos
  acabo acaba acaban acabar acabamos diga digas digan dice dicen dicho dijo dijeron digo dime dile dinos decir decirme decidme se sabe saben sabes sabemos saber doy da dan dar dado dio dame danos
  pone ponen pongo ponemos poner puse puso puesto ponga pon ponerle pondria ve ven veo ver visto vemos vi sigue siguen sigo seguimos seguir
  vale valen valia valiendo valer sirve sirven servir pide piden pido pedir pidio pidieron viene vienen venir vino venga sale salen salir salio salga saldra
  creo cree creen parece parecen acuerdo acuerdas recuerdo recuerdas cuenta cuentame encuentro encuentra prueba empieza empezamos escribe escribir escribo escrito contesto contestaron
  quedo sube subo subir subimos coge cojo coger`),
  ...list("llev qued us pregunt mir busc encontr confirm comprob revis necesit cont explic dej cambi toc empez termin contest habl pens apunt guard cort prepar public pas mand envi lleg aprob esper").flatMap((verb) => END.map((end) => verb + end)),
  "use", "uses", "usen", "busque", "saque", "corte", "corten", "publique", "publiquen", "llegue", "indica", "indicame"]);

/** What is asked of a thing. A row that does not speak about it does not answer, whatever else it shares. */
const ASKED = Object.entries({
  price: "precio precios cuesta cuestan costar costo coste costes costaba costara tarifa tarifas euro euros eur importe cobra cobrar cobramos cobro pagar pago paga pagan caro cara barato barata",
  measure: "medida medidas mide miden medir medira tamano tamanos largo larga ancho ancha alto altura anchura longitud dimension dimensiones grosor grueso cm mm centimetro centimetros milimetro milimetros metro metros",
  lasts: "dura duran durar duren durara duracion segundos minutos tarda tardan tardar",
  time: "hora horas dia dias fecha fechas plazo plazos",
  finish: "color colores tono tonos acabado acabados barniz barnices pintura tinte laca mate brillo brillante satinado",
}).flatMap(([asked, words]) => list(words).map((word) => [word, asked]));
/** Words that name the same thing. */
const SAME = ["logo logos logotipo logotipos", "foto fotos fotografia fotografias imagen imagenes", "video videos reel reels clip clips", "balda baldas estante estantes repisa repisas", "pared paredes muro muros",
  "tirador tiradores pomo pomos", "desnivelada desnivelado desnivel torcida torcido inclinada inclinado", "anuncio anuncios campana campanas", "pieza piezas carrusel carruseles cartel carteles post posts publicacion publicaciones historia historias story stories banner banners folleto folletos anuncio anuncios"].map(list);
const MEANS = new Map(ASKED.map(([word, asked]) => [word, { asked, means: [asked] }]));
SAME.forEach((words, index) => { for (const word of words) MEANS.set(word, { asked: null, means: [...(MEANS.get(word)?.means ?? []), "same" + index] }); });
const NUMBERS = new Set(list("dos tres cuatro cinco seis siete ocho nueve diez doce quince veinte treinta"));
const HOW = { cuanto: "many", cuanta: "many", cuantos: "many", cuantas: "many", cuando: "time", quien: "who", quienes: "who", donde: "where", cual: null, cuales: null, como: null, que: null, q: null, k: null };

const ARTICLES = ["la", "el", "lo", "los", "las"];

const stem = (word) => { const one = word.replace(/(?<=\w{4})it([oa]s?)$/, "$1").replace(/(?<=\w{3})s$/, ""); return one.replace(/(?<=\w{4})[aeo]$/, ""); };
const ENDS = /^(?:[aeo]|[aeo]s|[aei]r|[ae]n|[aei]mos|[ai]d[oa]s?|aba|ia|ando|iendo|cion|ciones|able|ables)?$/;
/** Two words are the same one if they mean the same, have the same root, or are two forms of a long one. */
function same(one, other) {
  if (one.number || other.number) return one.word === other.word;
  if (one.means.some((what) => other.means.includes(what))) return true;
  if (one.stem === other.stem) return true;
  let n = 0;
  while (n < one.stem.length && one.stem[n] === other.stem[n]) n++;
  return n >= 5 && ENDS.test(one.stem.slice(n)) && ENDS.test(other.stem.slice(n));
}
/** Whether a finger went to the key beside it, left one letter out, or changed the order of two. */
function slip(one, other) {
  const limit = one.length >= 9 ? 2 : one.length >= 5 ? 1 : 0;
  if (!limit || Math.abs(one.length - other.length) > limit || other.length < 4) return false;
  const rows = [[...Array(other.length + 1).keys()]];
  for (let i = 1; i <= one.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= other.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (one[i - 1] === other[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && one[i - 1] === other[j - 2] && one[i - 2] === other[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[one.length][other.length] <= limit;
}

const wordOf = (word) => ({ word, stem: stem(word), number: /^\d/.test(word), asked: MEANS.get(word)?.asked ?? null, means: MEANS.get(word)?.means ?? [] });
const KNOWN = [...MEANS.keys()].map(wordOf);
/** The words of a text, in order and by clauses: in «el banco, ¿qué barniz lleva?» what is asked begins after the comma. */
const clauses = (text) => plain(text).split(/[.,](?!\d)|[;:!?¿¡\n]+/).map((part) => (part.match(/[a-z]+|\d+(?:[.,]\d+)*/g) ?? []).map((word) => word.replace(/(?<=\d)\.(?=\d{3})/, ""))).filter((part) => part.length);

/** «La de la ventana»: they name a thing by what only says which one it is. */
function ofThat(words, at) {
  const word = (back) => words[at - back]?.word, of = (back) => ["de", "del"].includes(word(back)), back = of(1) ? 2 : ARTICLES.includes(word(1)) && of(2) ? 3 : 0;
  return back > 0 && ARTICLES.includes(word(back));
}
/**
 * What a question asks. `words`: what it speaks about. `must`: the ones without which there is no answer, that is, what goes
 * after «qué», what is asked of the thing («precio») and the thing itself («precio de la cena»).
 */
function read(text, known = null) {
  const words = [], must = [];
  for (const part of clauses(text)) {
    const own = part.map((raw) => {
      if (Object.hasOwn(HOW, raw) || SAID.has(raw)) return { ...wordOf(raw), said: true };
      const one = wordOf(raw);
      return known && !one.number && !one.means.length && !known.some((other) => same(one, other)) ? fixed(one, known) : one;
    });
    const next = (from, only = () => true) => { for (let i = from; i < own.length && only(own[i]); i++) if (!own[i].said && !own[i].number) return own[i]; return null; };
    // What a thing is used in or for is not the thing: «qué precio pongo en el cartel».
    const direct = (one) => !["en", "con", "para", "por", "sin"].includes(one.word);
    own.forEach((one, at) => {
      if (Object.hasOwn(HOW, one.word) && own.slice(0, at).every((other) => other.said)) {
        const what = /^(?:que|q|k)$/.test(one.word), before = own[at - 1]?.word, how = what && before === "por" ? "why" : HOW[one.word];
        if (how) must.push({ ...one, asked: how, means: [how] });
        // «Qué» asks about what goes right after it. «Que ya está aprobado» asks nothing, and neither does «la que espera».
        const about = what ? own.slice(at + 1, at + 2).find((other) => !other.said && !ARTICLES.includes(before)) : ["many", null].includes(how) ? next(at + 1) : null;
        // «Cuántas baldas» asks how many there are, and not how long they are.
        if (about) must.push(how === "many" && one.word.endsWith("s") && !about.asked ? { ...about, count: true } : about);
      }
      if (one.said) return;
      words.push({ ...one, that: ofThat(own, at) });
      if (one.asked) { const what = next(at + 1, direct); if (what) must.push(what); }
    });
  }
  return { words, must };
}
/** A word that is nowhere may be one that is there, with a letter wrong. */
function fixed(one, known) {
  const other = known.find((there) => slip(one.word, there.word)) ?? KNOWN.find((there) => slip(one.word, there.word));
  return other ? { ...other, that: false } : one;
}

/** A row, read once: `head`, what its title is about; `rest`, what only says which one («de la ventana»). */
function index({ title, question, answer, client }) {
  const words = (text) => clauses(text).flat(), all = words(title), second = all.map((word, at) => (word === "de" || word === "del" ? at : -1)).filter((at) => at >= 0)[1] ?? all.length;
  const what = (words) => words.filter((word) => !SAID.has(word) && !Object.hasOwn(HOW, word)).map(wordOf), told = what(words(answer));
  // What it answers: what its title names, what its question asks and what its answer gives.
  const has = new Set([...what(all), ...read(question).must, ...told].map((one) => one.asked).filter(Boolean));
  if (told.some((one) => one.number) || words(answer).some((word) => NUMBERS.has(word))) has.add("many");
  if (/\best(?:a|an) en\b/.test(plain(answer))) has.add("where");
  const counted = [title, question, answer].flatMap((text) => words(text).filter((word, at, whole) => at && (/^\d/.test(whole[at - 1]) || NUMBERS.has(whole[at - 1])))).map(wordOf);
  return { counted, head: what(all.slice(0, second)), rest: what(all.slice(second)), said: [...what(words(question)), ...told], client: what(words(client)), has };
}

/**
 * The rows that share something with a text, best first.
 * @param {string} text  @param {object[]} rows  @param {(row: object) => { title: string, question?: string, answer: string, client?: string }} say
 * @returns {{ row: object, score: number, fits: boolean, shares: string[] }[]}  shares: the words of the text that it has, without the ones of the name of its client
 */
export function about(text, rows, say) {
  const all = rows.map((row) => ({ row, own: index(say(row)) })), known = all.flatMap(({ own }) => [...own.head, ...own.rest, ...own.said, ...own.client]);
  const { words, must } = read(text, known), seen = new Set(), asks = words.filter((one) => { const key = one.means[0] ?? one.stem; return seen.has(key) ? false : seen.add(key); });
  const found = all.map(({ row, own }) => {
    const at = (one) => (own.head.some((other) => same(one, other)) ? 3 : own.rest.some((other) => same(one, other)) ? 2 : own.said.some((other) => same(one, other)) ? 1 : 0);
    const theirs = (one) => own.client.some((other) => same(one, other)), there = (one) => (one.count ? own.counted.some((other) => same(one, other)) : one.asked ? own.has.has(one.asked) : at(one) > 0 || theirs(one));
    const shared = asks.filter((one) => at(one)), missing = asks.filter((one) => !one.number && !at(one) && !there(one)), things = shared.filter((one) => !one.asked && !one.number);
    // The name of the client says little, because every row of theirs could have it, and alone it says nothing.
    const said = (one) => [...own.head, ...own.rest, ...own.said].some((other) => other.stem === one.stem);
    const score = shared.every(theirs) ? 0 : shared.reduce((sum, one) => sum + (theirs(one) ? 1 : at(one) * (one.asked ? 2 : 1)) + (must.some((other) => same(one, other)) ? 1 : 0) + (said(one) ? 0.5 : 0), 0);
    // Only «de la ventana» is not enough to speak about the shelf of the window, unless they say «la de la ventana».
    const named = things.some((one) => !theirs(one) && (at(one) !== 2 || one.that)) || shared.some((one) => one.number || (one.asked && things.every(theirs))), asked = [...shared, ...must].some((one) => one.asked && there(one));
    const enough = !missing.length || (asked && things.length && missing.length <= 2) || (shared.length >= 3 && missing.length < shared.length);
    return { row, score, fits: shared.length > 0 && named && Boolean(enough) && must.every(there), shares: shared.filter((one) => !theirs(one)).map((one) => one.word), theirs: asks.some(theirs) };
  });
  const some = found.some((one) => one.score);
  return found.filter((one) => one.score || (!some && one.theirs)).sort((a, b) => b.score - a.score || b.fits - a.fits).map(({ theirs, ...one }) => one);
}
/** The one a question is about, or null: if another one shares more or the same, it is not known which. */
export function theOne([first, second]) {
  return first?.fits && !(second?.fits && second.score === first.score) ? first.row : null;
}
