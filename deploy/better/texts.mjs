// The words of the sample. What each proposal says is in proposals.mjs.
const WORDS = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
export default {
  down: "Esta parte de la muestra no responde ahora. Vuelve a probar en un minuto.",
  bar: {
    region: "Antes y después", sides: "Qué versión se ve", before: "Antes", after: "Después", what: "Qué cambia", title: "Qué cambia en esta pantalla", some: "{on} de {n}", fault: "Es un fallo de hoy.",
    aboutBefore: "Ves la versión de hoy. Cada versión guarda lo suyo: lo que marques en una no cambia en la otra.",
    aboutAfter: "Ves la nueva. Apaga un cambio y la pantalla vuelve a ser la de hoy en esa parte.",
    aboutSome: "Ves la nueva con unos cambios encendidos y otros apagados. Lo apagado está como hoy.",
    none: "Aquí no cambia nada", one: "Aquí cambia una cosa", many: "Aquí cambian {n} cosas", rest: "En otras pantallas ({n})", role: "Verlo como", restart: "Empezar de nuevo los datos", restartFailed: "No se ha podido.", guide: "Todos los cambios", menu: "Cambiarme el menú en 15 segundos", menuAbout: "Hace como si otra persona te lo cambiara. Ponte a escribir algo y espera.", odd: "Ver cifras que engañan", even: "Volver a las cifras de siempre", oddAbout: "Pone Google en el hotel y le quita días a la panadería, en las dos versiones.", menuSoon: "Tu menú cambia en unos segundos. Ponte a escribir.", close: "Cerrar",
  },
  guide: {
    title: "¿Qué entra en OikSys?", list: "Los cambios", see: "Imágenes de", before: "Antes", after: "Después", sizes: { phone: "iPhone", mac: "Ordenador" },
    about: (n) => `Son ${WORDS[n] ?? n} cambios y un grupo de arreglos. Toca cada uno, compáralo con lo de hoy y marca si entra. Al acabar, copia tu respuesta y pégala en el chat.`,
    than: "«Antes» es la última versión completa, más nueva que la que tienes en la 8452.",
    fixes: (n) => `${WORDS[n] ? WORDS[n][0].toUpperCase() + WORDS[n].slice(1) : n} arreglos pequeños`, fixesAbout: "Aquí no hay que elegir entre dos formas. Se contestan todos juntos. Toca uno para verlo.", askAll: "¿Entran?",
    left: "Lo que se ha quitado",
    whole: "Verla entera", allBefore: "Como es hoy", allAfter: "Con todos los cambios", others: "También en", workshop: "el taller", clinic: "la clínica",
    faults: "Fallos que ya se arreglan", faultsAbout: "No hay que elegirlos. Están aquí para que los veas.",
    know: "Sobre la muestra",
    knows: ["En la 8452 faltan cosas que «Antes» ya tiene: «Nuevo pendiente» y «Más tarde» en Inicio, y «Pendientes» y «Recepción» en la ficha del cliente. Su menú es más largo, con 24 entradas en vez de 18. El aspecto es el mismo.", "Todo son datos inventados. Puedes tocar lo que quieras: tus tres direcciones de siempre no cambian.", "Arriba de cada pantalla se pasa de «Antes» a «Después», y en «Qué cambia» se apaga y se enciende cada cambio.", "Un subrayado rosa de puntos señala lo que OikSys todavía no hace de verdad.", "«Las pruebas» son mañanas de trabajo que hicieron agentes que no conocían OikSys. Ninguno es una persona, ni usó un iPhone de verdad.", "Cada cambio puede entrar sin los demás."],
    picture: (name, side, size) => `${name}, ${side.toLowerCase()}, en ${size}`,
    tryBefore: "Tocar el antes", tryAfter: "Tocar el después", gain: "Se gana", lose: "Se pierde", base: "En qué me baso", piece: "Entra con la pieza", note: "Ojo", why: "Por qué",
    onlyPhone: "Solo cambia en el iPhone. Para tocarlo, abre esta página allí.", onlyComputer: "Solo cambia en el ordenador. Para tocarlo, abre esta página allí.",
    ask: "¿Entra?", answers: { in: "Entra", out: "No entra", ask: "Tengo dudas" }, next: "Siguiente",
    count: "{done} de {all} contestados", copy: "Copiar mi respuesta", copied: "Copiada", answer: "Tu respuesta", byHand: "No se ha podido copiar sola. Copia el texto:", close: "Cerrar",
    lines: { in: "Entran:", out: "No entran:", ask: "Tengo dudas:", "": "Sin contestar:" },
  },
};
