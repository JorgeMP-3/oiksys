// OikSys frame v1 · the Spanish text of «Tu empresa» (company.js). What says «cliente» here is an example of what a company
// changes: company-view.js writes it with the word that is being tried, so this file does not go through client-words.js.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
const first = (names, n = 3) => (names.length > n + 1 ? `${names.slice(0, n).join(", ")} y ${names.length - n} más` : list(names));

export default {
  title: "Tu empresa", save: "Guardar", saving: "Guardando…", discard: "Descartar", see: "Ver cómo queda", form: "Lo que puedes cambiar",
  views: { brand: "Marca", words: "Palabras", roles: "Puestos", applications: "Aplicaciones" },
  parts: { name: "el nombre", logo: "el logotipo", colour: "el color", noun: "la palabra", roles: "los puestos", applications: "las aplicaciones" },
  pending: (parts) => `Sin guardar: ${list(parts)}`,
  last: (day, who, parts) => `${day}, ${who} cambió ${list(parts)}.`, someone: "alguien",
  back: { one: "Volver a como estaba", many: "Volver a…", title: "Volver a como estaba", until: (day) => `Hasta ${day}`, first: "Como al principio", differs: (parts) => `Cambia ${list(parts)}` },
  did: { save: "Guardado", back: "Como estaba" }, everyone: "Ya lo ve toda la empresa",
  denied: ["Esto lo cambia quien administra", "Tu cuenta no puede cambiar los datos de la empresa."], down: ["No se han podido cargar los datos de la empresa", "Suele volver en unos minutos."],
  problems: { conflict: (who) => `${who || "Alguien"} ha guardado otros cambios antes. Los tuyos siguen aquí: revísalos y vuelve a guardar.`, kept: "Sí se había guardado.", lost: "No se llegó a guardar.", check: "Comprobar" },

  name: { label: "Nombre", missing: "Escribe el nombre de la empresa.", long: "Como mucho, 60 letras.", invalid: "Tiene que empezar por una letra o un número, y sin < > { } ni comillas dobles." },
  logo: { label: "Logotipo", none: "Sin logotipo", add: "Subir un logotipo", change: "Cambiar", remove: "Quitar", reading: "Preparando la imagen…", light: "Sobre claro", dark: "Sobre oscuro", drop: "PNG, JPG, SVG o WebP. También puedes soltarlo aquí.",
    problems: { type: "No se ha podido abrir como imagen. Prueba con un PNG o un JPG.", empty: "La imagen está vacía o es de un solo color.", heavy: "No se ha podido dejar en un tamaño razonable. Prueba con otra más sencilla." },
    on: { light: "En oscuro lleva un fondo blanco: sus colores no se verían.", dark: "En claro lleva un fondo negro: sus colores no se verían.", any: "" } },
  colour: { label: "Color", own: "El de OikSys", ours: "El de la empresa", pick: "Elegir un color", hex: "Código del color", logo: "Del logotipo", reach: "Va en el botón principal, en los enlaces y en donde estás. El logotipo de OikSys sigue igual.",
    faint: "Con este color no se leen los enlaces ni el botón.", nearest: "El más parecido que sí se lee", use: "Usar este", invalid: "Escríbelo como #0f766e." },

  words: { ask: "¿Con quién o con qué trabaja tu empresa?", common: ["cliente", "paciente", "alumno", "socio", "obra", "expediente"], other: "Otra palabra", one: "Uno", many: "Varios", gender: "Se dice", m: (word) => `el ${word}`, f: (word) => `la ${word}`,
    reads: "Así se leerá", examples: ["Nuevo cliente", "Todos los clientes", "¿De qué cliente es?", "Ningún cliente se llama así."],
    missing: "Escribe la palabra.", invalid: "En minúsculas y solo con letras: «paciente», «obra nueva»." },

  roles: { people: (names) => list(names), name: "Nombre del puesto", missing: "Escribe el nombre del puesto.", long: "Como mucho, 40 letras.", invalid: "Tiene que empezar por una letra o un número, y sin < > { } ni comillas dobles.", repeated: "Ya hay otro puesto con ese nombre.",
    menu: "Su menú", phone: "En la barra del móvil y en el ordenador", computer: "Solo en el ordenador", all: "Fuera del menú: lo abre desde Todo", closed: "Sin permiso: no lo puede abrir", permission: "Los permisos se dan en Administración.",
    up: (name) => `Subir ${name}`, down: (name) => `Bajar ${name}`, take: "Quitar", put: "Poner", same: "Cambiar el nombre no cambia lo que puede hacer.", first: "Siempre es lo primero" },

  applications: { on: "Encendida", off: "Apagada", everyone: "todos los puestos", used: (names) => (names.length ? `La ${names.length === 1 && names[0] !== "todos los puestos" ? "usa" : "usan"} ${first(names)}` : "Hoy no la usa nadie"), turn: (name) => `${name}, encendida`,
    loses: (names) => (names.length === 1 && names[0] !== "todos los puestos" ? `Deja de verla ${names[0]}.` : `Dejan de verla ${first(names)}.`), gains: (names) => (names.length === 1 && names[0] !== "todos los puestos" ? `Vuelve a verla ${names[0]}.` : `Vuelven a verla ${first(names)}.`),
    home: { pieces: "En Inicio ya no sale lo que hay que revisar.", signals: "En Inicio ya no salen sus avisos." }, page: "En la ficha de un cliente ya no sale su apartado.", keeps: "No se borra nada: al encenderla vuelve igual.", nobody: "Nadie la usa: no cambia nada para nadie." },

  look: { title: "Así queda", as: "Lo ve", device: "Aparato", phone: "Móvil", computer: "Ordenador", frame: (name) => `Vista previa: OikSys como lo ve ${name}`, waiting: "Preparando la vista previa…", down: "No se ha podido preparar la vista previa.", person: (name, role) => `${role} · ${name}`, note: "Aquí puedes moverte. No se guarda nada." },
  count: (n) => plural(n, "cambio sin guardar", "cambios sin guardar"),
};
