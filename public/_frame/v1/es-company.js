// OikSys frame v1 · the Spanish text of the page of the company (Administración, «Empresa»). What says «cliente» here is
// what a company changes: company-view.js writes the examples with the word that is being tried, so this file does not go
// through client-words.js.
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
const parts = { name: "el nombre", logo: "el logotipo", noun: "la palabra", menus: "los menús" };
const named = (ids) => list(ids.map((id) => parts[id]));

export default {
  title: "Empresa", form: "Lo que puedes cambiar", save: "Guardar", saving: "Guardando…", discard: "Descartar",
  pending: (ids) => `Sin guardar: ${named(ids)}.`,
  denied: ["Esto lo cambia quien administra", "Tu cuenta no puede cambiar los datos de la empresa."], down: ["No se han podido cargar los datos de la empresa", "Prueba otra vez en unos minutos."],
  did: { save: ["Guardado", "Ya lo ve todo el equipo en la próxima página que abra."], back: ["Hecho", "La empresa vuelve a estar como entonces."] },
  last: (day, who, ids) => `${day}, ${who} cambió ${named(ids)}.`, someone: "alguien", server: "quien lleva el servidor",
  older: { one: "Volver a como estaba", many: "Volver atrás", title: "¿A qué momento quieres volver?", before: (ids) => `Antes de cambiar ${named(ids)}`, called: (name) => `Cuando se llamaba ${name}`, first: "Como al principio" },
  problems: {
    changed: (who, theirs) => `${who || "Alguien"} ha cambiado ${named(theirs)} mientras tanto.`, both: (ids) => `Los dos habéis cambiado ${named(ids)}: aquí sigue lo tuyo. Míralo antes de guardar.`, apart: "Lo tuyo sigue aquí, sin guardar.",
    logo: "Ese logotipo no se ha podido guardar. Prueba con otra imagen.", pages: "No se han podido preparar las páginas, así que no se ha cambiado nada.", check: "Comprobar",
  },
  signIn: {
    never: "En la página de entrada y en los correos el nombre no se cambia desde aquí: siguen con el anterior. Ahí lo cambia quien lleva el servidor.",
    later: "La página de entrada y los correos aún no tienen este nombre. OikSys lo vuelve a intentar solo.",
  },

  name: { label: "Nombre", missing: "Escribe el nombre de la empresa.", long: "Como mucho, 60 letras.", invalid: "Solo letras, números, espacios, puntos, comas, guiones, apóstrofos, paréntesis y «&» con un espacio detrás." },
  logo: { label: "Logotipo", hint: "PNG, JPG, SVG o WebP.", add: "Subir un logotipo", change: "Cambiar el logotipo", reading: "Preparando la imagen…", light: "Sobre claro", dark: "Sobre oscuro",
    problems: { type: "No se ha podido abrir como imagen. Prueba con un PNG o un JPG.", empty: "La imagen está vacía o es de un solo color.", heavy: "La imagen es demasiado complicada. Prueba con otra más sencilla." },
    on: { light: "En oscuro lleva un fondo blanco, porque si no sus colores no se verían.", dark: "Lleva un fondo oscuro, porque si no sus colores no se verían." } },
  words: { label: "¿Cómo llamáis a los clientes?", common: ["cliente", "paciente", "alumno", "socio", "obra", "expediente"], other: "Otra palabra", one: "Uno", many: "Varios", gender: "Se dice", m: (many) => `los ${many}`, f: (many) => `las ${many}`,
    examples: ["Nuevo cliente", "Todos los clientes", "¿De qué cliente es?", "Ningún cliente se llama así."], missing: "Escribe la palabra, para uno y para varios.", invalid: "En minúsculas y solo con letras: paciente, obra nueva." },
  menus: { label: "Menú de cada puesto", role: "Puesto", phone: "Los primeros, y abajo en el móvil", after: "Después", last: "Los últimos", up: (name) => `Subir ${name}`, down: (name) => `Bajar ${name}`, take: (name) => `Quitar ${name}`, put: "Poner", putOf: (name) => `Poner ${name} en el menú`,
    first: "Siempre la primera", reset: "Volver al orden de OikSys", empty: "Este puesto todavía no puede abrir ninguna página.", note: "El orden no da ni quita permisos. Quien ha ordenado su menú en Mi perfil sigue con el suyo." },

  look: {
    title: name => `Así se ve ${name}`, entry: "Al entrar", heading: "Entra a tu espacio de trabajo", login: "Entrar",
    invitation: "Cuando entra alguien nuevo", place: name => `Ya tienes sitio en ${name}`,
    who: name => `Te ha invitado ${name}`, today: hour => `Hoy a las ${hour}`,
    start: "Entra sin contraseña", unlock: "Tu ordenador te pedirá lo mismo que cuando lo enciendes.", open: "Abrir mi cuenta",
    bar: "Arriba, en todas las páginas", reads: "Donde sale la palabra", mail: "En el correo de una invitación", subject: name => `Ya puedes entrar en ${name}`,
  },
};
