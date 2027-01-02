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

// A masculine word that stands alone: «Todos», «Ver todos», «no lo incluyen», «archivarlo», «Sigue archivado». Nothing beside it
// says what it names, so with a feminine noun each one has to be known (KNOWN): in «Obra: Todos» it named the works.
const L = "(?<!\\p{L})", R = "(?!\\p{L})", NOUNS = "(?:sábados?|módulos?|títulos?|vínculos?|capítulos?|artículos?|cálculos?|símbolos?|resultados?|estados?|lados?|contenidos?|periodos?|sentidos?|pedidos?|demasiados?|cuidado)";
const END = `(?=$|[.,;:!?»)…]| (?:en|de|con|a|al|que|y|sin|para|por|o|si|cuando|no|se|te|ya|más|desde|hasta|es|está|están|son|sale|salen|ha|han|hay|tiene|tienen|sus?|tus?|el|la|los|las|le|lo)${R})`;
const ALONE = `(?<!${L}(?:lo|algo|nada|de|lo más) )(?:todos|ninguno|algunos?|otros?|unos?|muchos|varios|cuántos|nuevos?|estos|esos|ellos|primeros?|últimos?|suyos?|tuyos?)${END}|(?<=${L}(?:a|de|con|por|para|en|sin) )(?:él|ellos)${R}`;
const DONE = `(?!${NOUNS}${R})\\p{L}{2,}(?:ad|id)os?`, STATE = `(?:está|están|estar|esté|sigue|siguen|queda|quedan|ser|es|son|sido) ${DONE}${R}|^${DONE}$`;
const OBJECT = `(?:no|se|te|me|ya|que|quien|si|cuando|nadie|alguien|solo|pero|todavía|aún|antes|le) los? (?!que|de|más|mismo|demás|necesit)(?=\\p{L}{1,4} \\p{L}+[ao]do|\\p{L}*(?:en|an|es|as|e|a|ó|é)${R})`;
// «Pídeselo», «inténtalo»: the whole thing, and never one of the list.
const JOINED = `(?!(?:pídeselo|inténtalo|intentarlo|pregúntaselo|díselo|dilo|preguntarlo|dátelo|dínoslo|cuéntalo|propónlo|confírmalo|pedírselo|${NOUNS})${R})\\p{L}+(?:(?:ar|er|ir|ír|ndo)(?:se|te|me)?|[áéíóú][^áéíóú\\s]{1,3}[aeiou])los?${R}`;
const LOOSE = new RegExp(`${L}(?:${ALONE}|${STATE}|${OBJECT}|${JOINED})`, "iu");
export const standsAlone = (text) => LOOSE.test(text);

/** The texts of a catalogue, each with its place in it. A function gives its literals, and both of what it chooses from. */
export function textsOf(value, place = "") {
  if (typeof value === "string") return [[place, value]];
  if (typeof value !== "function") return Object.entries(value ?? {}).flatMap(([key, one]) => textsOf(one, place ? place + "." + key : key));
  // What goes through `agree` is already said in both ways.
  const source = value.toString().replace(/agree\("[^"]*", "[^"]*"\)/g, '"…"');
  return ["$2", "$4"].flatMap((chosen) => {
    let one = source;
    for (let deep = 0; deep < 4; deep++) one = one.replace(/\$\{[^"`{}]*\? *(["`])([^"`]*)\1 *: *(["`])([^"`]*)\3\}/g, chosen);
    return [...one.matchAll(/(["`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((found) => [place, found[2].replace(/\$\{[^}]*\}/g, "…")]);
  });
}

// What each one that is read beside a feminine noun does name. A new one is written here only by whoever has looked at what it names.
// One that is so short that it could name anything goes whole (`/^Verlo$/`).
const KNOWN = {
  "an advertisement": ["que lo mires", "que los mires", "Pausados"],
  "the products": ["Todos los productos"],
  "the kinds of piece": ["Tipo: Todos", "kinds.all: Todos"],
  "the formats": ["Cada uno se comprobará en Plane"],
  "the days": ["Últimos"],
  "the notices": ["Elige uno para leerlo", "Ver todos en Plane", "Ver todos en «Avisos»", "Los de tus agentes se van cuando los abres", "puedes recibirlos por correo o desactivarlos"],
  "the mail and the messages": ["esperan a que alguien los clasifique"],
  "the month": ["para leerlo aquí"],
  "other groups of figures": ["en otra moneda o forma de contar"],
  "the permission or the access": ["Dejan de tenerlo", "Dátelo en Administración", "Accesos del equipo, cada uno", "accesos con el equipo, sin pasarlos", "si lo tienes disponible", "te lo puede dar", "solo suyo", "lo que hay guardado, y mientras tanto no da nada. Cámbialo", "ya lo tiene", "Ya lo tiene", "no lo da. Lo que elijas", "cámbialo en", "Si tampoco sale ahí, puede que no tengas permiso para verlo", "del que sacarla, su página dice cuál y quién se lo quita", "Quítaselo en cada uno"],
  "a role": ["Confirmado", "rol confirmado", "pídelo en {profile} › «{role}»", "Puesto: Ninguno", "Departamento: Ninguno", "Para cambiarlo después, elígela en la lista: «Cambiar su puesto»", "«Cambiar su puesto»: de él sale"],
  "the menu and its button": ["o desde Menú completo si no está en él", "menú y un", "o en el tuyo si lo has cambiado", "Púlsalo, al pie del menú", "lo que no pongas en él", "Siempre el primero", "ha ordenado su menú en Mi perfil sigue con el suyo", "Los primeros, y abajo en el móvil", /^(?:menus\.last: )?Los últimos$/],
  "the notice of the space": ["el propietario puede ajustarlo en «Permisos y espacio»"],
  "a problem": ["Contar un problema y seguirlo", "Nadie más administra: queda apuntado aquí", "Cuando alguien cuente uno", "Todavía no has contado ninguno", "Cuando lo comparta contigo, sigue en «Problemas»", "Cuando lo compartan contigo, sigue en «Problemas»", "Los que cuenta tu equipo están en Inicio"],
  "a text of what is known": ["Escríbelo sin copiar", "Nadie lo ha escrito aún", /^Escribirlo(: |$)/, "Alguien lo ha cambiado antes y no se ha podido leer", "cópialo antes de cerrar", "Guárdalo otra vez"],
  "an answer, or what was asked": ["did.answered: Contestado", "did.drafted: Enviado. Falta que alguien lo apruebe", "did.asked: Preguntado", "Esto ya lo contesta", "Míralo otra vez antes de aprobar", "y lo leerá quien ya puede leerlo", "Elige a quién se lo preguntas", "Pregúntaselo al equipo, o escríbelo si lo sabes", "search.noMatch.only: Se lo preguntas a", "Nadie lo ve hasta que lo envías tú"],
  "OikSys": ["Instalarlo en un", "Instalarlo en tu ordenador", "Ponerlo en claro o en oscuro", "elige allí cómo verlo", "los colores de tu empresa si los tiene", "account.mode: Si lo ves claro u oscuro"],
  "the assistants, their connectors and their plugins": ["Ver si ya está conectado", "Para probarlo, pregúntale", "conectores: cada uno se añade", "conectarlo a", "tres conectores. Cada uno", "Ninguno te pide una clave", "habilitar antes", "habilitado antes", "ve lo mismo que tú", "Añádelo una vez", "ya lo ofrece, elígelo", "Termina de añadirlo", "Para usarlo, escribe", "y elígelo", "Para cortarlo", "actívalo solo", "Añádelo a tu asistente", "sigue conectado", "Instala estos en tu ordenador", "y lo aceptara al conectarlo", "los que tienes conectados", "Conectarlo"],
  "an agent, and what is allowed to it": ["Su persona puede volver a conectarlo", "agent.now: conectado", "agent.door.allowed: Permitido", "agent.door.endedOther: Desconectado", "agent.door.keep: Dejarlo", "agent.door.confirm: Sí, cortarlo", "Solo tú puedes aprobarlo, en Inicio", "no hay ningún agente nuevo", "Si no reconoces un agente, desconéctalo", "Si no lo reconoces, córtalo", "al conectarlo no le diste ningún permiso", "Para volver a usarlo tendrás que conectarlo otra vez", "se ha desconectado, porque los agentes no responden", "La empresa lo ha parado para los agentes de todos", "Cerrar sesión no lo para: para eso, córtalo", "Los agentes de empresa que llevaba siguen: revísalos", "Un cuadrado siempre es un agente", "Aquí puedes cortarlo"],
  "how an agent is connected: its file, its line and what Claude asks": ["Ábrelo con doble clic e instálalo", "agent.door.again: Descargarlo otra vez", "agent.door.copied: Copiado", "Si no sabes qué es, no es el tuyo", "Te lo pregunta Claude"],
  "the programs of a company": ["Qué programas se miran, y quién responde de cada uno"],
  "a change, a plan, a file": ["compártelo con el remoto", "hasta que lo confirmes", "sin descargarlos", "Subirlos es una decisión"],
  "the account of Plane": ["Conectado"],
  "the settings of the portal of before": ["puedes revisarlos y borrarlos juntos"],
  "the data of a tool": ["Los datos llegan a tu ordenador: trátalos con cuidado", "que llegan a tu ordenador: trátalos con cuidado"],
  "the number of WhatsApp": ["Hazlo cuando WhatsApp haya aceptado el número", "falta que lo acepte desde su perfil"],
  "the sign-in": ["solo si lo exige su puesto", "tendrá que confirmarlo con su móvil", "le envía un enlace nuevo a su correo", "Con él se vuelve a poner la cara"],
  "nothing in particular": [/^Verlo$/, "si te lo pide y pulsa", "Entendido", "lo más urgente primero", "lo más reciente primero", "lo más importante primero", "alguien lo haya resuelto", "Verlo en Inicio", "deberías verlo", "puedes verlo", "para consultarlo", "cómo borrarlo", "Lo que está garantizado", "Si lo borras", "Cuando lo haga", "Puedes tocarlo todo", "Primero salen", "publica mientras pueda hacerlo", "Los roles de", "No se ha guardado", "Alguien lo ha cambiado antes. Esto es lo que hay ahora", "alguien lo ha hecho antes", "El servidor no lo ha aceptado", "Si no está hecho, guárdalo", "Comprobado: no se ha guardado", "did.type: Guardado", "Si falta conectarla, aquí puedes hacerlo"],
};
export const known = (text) => Object.values(KNOWN).flat().some((part) => (typeof part === "string" ? text.includes(part) : part.test(text)));

// Short labels read in a browser. Keep them tied to the page that tells us what they name.
const ON_PAGE = [
  ["/next/?", /^(Uno nuevo|(Dos|Tres|Cuatro|Cinco|Seis|Siete|Ocho|Nueve|Diez|\d+) nuevos)$/], // notices
  ["/next/perfil/?", /^Si lo ves claro u oscuro$/], // OikSys
  ["/next/clientes/? Un aula nueva", /^Dejarlo$/], // leave the form
  ["/next/todo/?", /^De Plane, Correo y Contraseñas hay que quitarlo allí\.$/], // access
  ["/next/guias/primer-dia/?", /Si todavía no tienes puesto, pídelo en Mi perfil › «Tu puesto»\.$/],
  ["/equipo/?ver=aplicaciones", /^Si alguien se va, se lo quita$/], // access
  ["/equipo/?abre&ver=aplicaciones", /^Gastado$/], // the budget
  ["/equipo/?ver=empresa", /^Cuando entra alguien nuevo$/],
  ["/equipo/?abre&ver=puestos", /^Los puestos, uno al lado de otro$/],
  ["/equipo/?ver=agentes", /^(Cortados|Qué ha hecho cada uno|Si paras uno, ningún agente entra en él|Parar (Actividad|Búsqueda|Inicio) para todos los agentes)$/],
  ["/equipo/?abre&ver=registro", /^(Todos los agentes|Desconectarlo|Deja de leer y de proponer, y lo que hizo sigue aquí\. Para que vuelva, Luis Pardo tiene que conectarlo otra vez\.)$/],
];
export function knownOnPage(where, text) {
  const page = where.replace(/^\/\?/, "/next/?"); // Inicio has both addresses.
  return ON_PAGE.some(([prefix, phrase]) => page.startsWith(prefix) && phrase.test(text));
}
