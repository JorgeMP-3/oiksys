// What is said to whoever loads the clients and the people from a list (src/filling-report.mjs), and how the columns of the two lists are called.
export const COLUMNS = {
  clients: { name: ["Cliente", "Nombre", "Nombre del cliente"], contact: ["Contacto", "Persona de contacto", "A quién llamar"], phone: ["Teléfono", "Móvil"], email: ["Correo", "Correo electrónico", "Email", "E-mail"], project: ["Proyecto de Plane", "Proyecto", "Plane"] },
  people: { name: ["Nombre", "Persona"], email: ["Correo", "Correo electrónico", "Email", "E-mail"], role: ["Puesto"], clients: ["Clientes", "Cliente"] },
};
/** Besides the name that the role has in the company. */
export const ROLE_WORDS = { member: [], client: ["Invitada", "De fuera del equipo"] };
export const EVERYONE = "todos";
/** Between the clients of one person. No company has it in its name, and many have a comma. */
export const BETWEEN = "|";

const one = (n, single, many) => `${n} ${n === 1 ? single : many}`;
const clients = (n) => one(n, "cliente", "clientes"), people = (n) => one(n, "persona", "personas");
export const and = (names) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${/^h?i(?!e)/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`;

export default {
  titles: { clients: "CLIENTES", people: "PERSONAS" },
  line: (n) => `línea ${n}`,
  creates: { clients: (n) => `Se ${n === 1 ? "crea" : "crean"} ${clients(n)}:`, people: (n) => `Se ${n === 1 ? "crea" : "crean"} ${people(n)}, sin escribirles todavía:` },
  created: { clients: (n) => `${n === 1 ? "Creado" : "Creados"} ${clients(n)}.`, people: (n) => `${n === 1 ? "Creada" : "Creadas"} ${people(n)}. Nadie ha recibido nada todavía.` },
  there: (n) => `Ya ${n === 1 ? "está, y no se toca" : `están ${n}, y no se tocan`}:`,
  wrong: (n) => `Hay que corregir ${one(n, "cosa", "cosas")}:`,
  sees: (names) => `ve ${names.length === 1 ? "a" : `${names.length} clientes:`} ${names.join(` ${BETWEEN} `)}`,
  seesAll: "ve todos los clientes, y cada cliente nuevo", seesNone: "no ve ningún cliente todavía", seesRole: (what) => `ve lo que da su puesto: ${what}`, guest: "no ve la lista de clientes",
  scope: { all: "todos los clientes", none: "ninguno", some: (names) => names.join(` ${BETWEEN} `) },
  which: { line: (name, n) => `${name} (el de la línea ${n} de los clientes)`, unlisted: (name) => `${name} (el de OikSys, que no está en la lista de clientes)`, archived: (name) => `${name} (archivado)`, another: (name) => `${name} (otro con ese nombre)` },
  sameName: (email) => `hay otra persona con ese nombre${email && `: ${email}`}`,
  differs: (what, listed, now) => `${what}: en la lista, ${listed}; en OikSys, ${now}`,
  fields: { name: "nombre", role: "puesto", clients: "clientes" },
  noRole: "sin puesto", owner: "propietario",
  archived: "está archivado, y la lista no lo recupera", contact: (words) => `en su ficha no está ${words}, y la lista no la cambia`,
  linked: "con su proyecto de Plane", renamed: (now) => `es el cliente que en OikSys se llama ${now}, por su proyecto de Plane`,
  unlinked: "no está enlazado con ese proyecto de Plane, y la lista no lo enlaza: se hace en Tareas",
  out: "no tiene acceso, y la lista no se lo devuelve", again: "se le quitó antes, y vuelve a crearse", refused: "el servicio de cuentas no aceptó ese correo",
  decide: "Lo que ya está y es distinto se cambia, si hace falta, en Administración o en la página del cliente.",
  none: { clients: "Ningún cliente nuevo.", people: "Ninguna persona nueva." },
  nothing: "No hay nada que añadir, y no se ha cambiado nada.",
  fix: "No se ha guardado nada. Corrige esas líneas y repite la orden.",
  notYet: "Todavía no se ha guardado nada.",
  moved: "Mientras lo leías ha cambiado algo en OikSys, y no se ha guardado nada. Esto es lo que pasaría ahora. Si te vale, repite la orden.",
  movedWrong: "Mientras lo leías ha cambiado algo en OikSys, y no se ha guardado nada. Corrige esas líneas y repite la orden.",
  ask: (n, m) => `¿Se ${n + m === 1 ? "crea" : "crean"} ${and([n && clients(n), m && people(m)].filter(Boolean))}? Escribe sí: `, yes: ["sí", "si"],
  next: (n) => `${n === 1 ? "Hay una persona" : `Hay ${n} personas`} sin invitar. Cuando quieras escribirles, ejecuta oiksys invite.`,
  forget: "La lista lleva datos de personas. Cuando ya no la necesites, bórrala de este servidor.",
  invite: {
    none: "No hay nadie sin invitar. Si a alguien le ha caducado el enlace, se le envía otro desde su página, en Administración.", noneOf: (email) => `${email} no está sin invitar. Mira en Administración si ya tiene su invitación: desde su página se le envía otra.`,
    who: (n) => `${n === 1 ? "Queda una persona" : `Quedan ${n} personas`} sin invitar:`,
    note: "El enlace de cada correo caduca en 24 horas. Un correo enviado no se puede recoger.",
    ask: (n) => `¿Se ${n === 1 ? "envía 1 invitación" : `envían ${n} invitaciones`}? Escribe ${n}: `,
    fewer: (n) => `Mientras lo leías ${n === 1 ? "ha dejado de esperarla una persona, y no se le ha escrito" : `han dejado de esperarla ${n} personas, y no se les ha escrito`}.`,
    sent: (n, all) => n === all ? `${n === 1 ? "Enviada 1 invitación" : `Enviadas ${n} invitaciones`}.` : `${n === 1 ? "Enviada 1 invitación" : `Enviadas ${n} invitaciones`} de ${all}.`,
    left: "Sin enviar:", waits: "el servicio de cuentas no responde. OikSys lo vuelve a intentar solo", refused: "el servicio de cuentas no ha aceptado ese correo",
    look: "En Administración, en «Aún no han entrado», se ve quién falta.",
  },
  problems: {
    not_csv: "no es un CSV. En la hoja de cálculo, elige «Guardar como» y el tipo CSV",
    too_long: "es demasiado larga. Pártela en varias",
    empty: "no tiene ninguna fila",
    open_quote: "aquí se abren unas comillas que no se cierran",
    no_headings: (word, needed) => `la primera línea tiene que decir las columnas, ${needed}, y empieza por ${word}`,
    column: (word, needed) => `no se entiende la columna ${word}. Esta lista lleva ${needed}`,
    column_twice: (word) => `la columna ${word} está dos veces`,
    column_missing: (word) => `falta la columna ${word}`,
    extra: (word) => `sobra ${word}: no está debajo de ninguna columna. Si es parte de un nombre, ponlo entre comillas`,
    name_missing: "falta el nombre",
    name: (word) => `${word} no vale como nombre: tiene que ser corto, sin arrobas ni signos que no se ven`,
    contact_missing: "hay un teléfono o un correo, pero falta a quién se llama. Pon un nombre, aunque sea «Recepción»",
    phone: (word) => `${word} no es un teléfono: solo valen cifras, espacios y los signos + ( ) . / -`,
    phone_number: (word) => `la hoja de cálculo ha convertido el teléfono en ${word}. Pon esa columna como texto y escríbelo otra vez`,
    project: (word) => `${word} no es la dirección de un proyecto de Plane`,
    project_twice: (_, line) => `ese proyecto de Plane ya está en la línea ${line}`,
    project_agent: "un agente de la empresa ya tiene ese proyecto de Plane. Deja vacía esa casilla y enlázalo después en Tareas",
    email_missing: "falta el correo",
    email: (word) => `${word} no es un correo`,
    role_missing: (_, allowed) => `falta el puesto. De una lista salen ${allowed}`,
    role: (word, allowed) => `${word} no vale como puesto. De una lista salen ${allowed}. Los demás, también el de administrar, se dan en Administración`,
    twice: (word, line) => `${word} ya está en la línea ${line}`,
    twice_looks: (word, line, other) => `${word} se confunde con ${other}, de la línea ${line}. Si son el mismo, quita uno. Si no, ponles algo que los distinga`,
    looks: (word, _, other) => `${word} se confunde con ${other}, que ya está en OikSys. Si es el mismo, escríbelo igual. Si es otro, ponle algo que lo distinga`,
    guest_clients: "una persona invitada no puede tener clientes. Deja vacía esa casilla o ponla en el equipo",
    client: (word, other) => `no hay ningún cliente que se llame ${word}${other ? `. ¿Es ${other}?` : ". Escríbelo como en su lista y, si son varios, sepáralos con |"}`,
    client_archived: (word, _, other) => `el cliente ${word}${other ? `, que en OikSys se llama ${other},` : ""} está archivado`,
    client_unlinked: (word, line) => `el cliente ${word}, de la línea ${line} de los clientes, no está enlazado con el proyecto de Plane que dice esa línea, y puede ser otro. Enlázalo en Tareas o, si es el mismo, deja vacía esa casilla`,
    client_looks: (word, line, other) => `${word} es un cliente que ya está en OikSys, y se confunde con ${other}, de la línea ${line} de los clientes, que es otro. Escríbelo como en esa lista o, si es el de OikSys, dáselo en Administración`,
    client_twice: (word) => `hay más de un cliente que se llama ${word}: dáselo en Administración`,
    client_everyone: (word) => `hay un cliente que se llama ${word}, y aquí esa palabra es para todos: dáselo en Administración`,
  },
};
