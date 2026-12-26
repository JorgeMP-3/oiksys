// The words of the sample. What each proposal says is in proposals.mjs.
export default {
  down: "Esta parte de la muestra no responde ahora. Vuelve a probar en un minuto.",
  bar: {
    region: "Antes y después", sides: "Qué versión se ve", before: "Antes", after: "Después", what: "Qué cambia", title: "Qué cambia en esta pantalla",
    aboutBefore: "Ves la versión de hoy. Cada versión guarda lo suyo: lo que marques en una no cambia en la otra.",
    aboutAfter: "Ves la nueva. Apaga una propuesta y la pantalla vuelve a ser la de hoy en esa parte.",
    none: "Aquí no cambia nada", one: "Aquí cambia una cosa", many: "Aquí cambian {n} cosas", rest: "En otras pantallas ({n})", role: "Verlo como", restart: "Empezar de nuevo los datos", restartFailed: "No se ha podido.", guide: "Todas las propuestas", menu: "Cambiarme el menú en 15 segundos", menuAbout: "Hace como si otra persona te lo cambiara. Ponte a escribir algo y espera.", odd: "Ver cifras que engañan", even: "Volver a las cifras de siempre", oddAbout: "Pone Google en el hotel y le quita días a la panadería, en las dos versiones.", menuSoon: "Tu menú cambia en unos segundos. Ponte a escribir.", close: "Cerrar",
  },  guide: {
    title: "Qué entra", list: "Propuestas", see: "Imágenes de", before: "Antes", after: "Después", sizes: { phone: "iPhone", mac: "Ordenador" },
    about: (n) => `Son ${n} cambios para la interfaz de OikSys. Cada uno puede entrar sin los demás. Toca el antes y el después, y marca lo que entra.`,
    allBefore: "La de hoy", allAfter: "La nueva, entera", others: "También en otras empresas:", workshop: "el taller", clinic: "la clínica",
    know: "Antes de tocar",
    knows: ["Arriba de cada pantalla puedes pasar de «Antes» a «Después». En «Qué cambia» se apaga y se enciende cada propuesta.", "Todo son datos inventados. Lo que marques en una versión no cambia en la otra, y «Empezar de nuevo los datos» lo devuelve al principio.", "Un subrayado rosa de puntos señala lo que OikSys todavía no hace de verdad.", "Tus tres direcciones de siempre siguen como estaban."],
    picture: (name, side, size) => `${name}, ${side.toLowerCase()}, en ${size}`, same: { phone: "En el móvil no cambia.", mac: "En el ordenador no cambia." },
    tryBefore: "Tocar el antes", tryAfter: "Tocar el después", gain: "Qué se gana", lose: "Qué se pierde", base: "En qué me baso", piece: "En qué pieza entra", works: "Qué no funciona de verdad",
    ask: () => "¿Entra?", answers: { in: "Entra", out: "No entra", ask: "Tengo dudas" },
    restTitle: "Lo que dejo como está", rest: ["La entrada, Webs, Mi perfil y Tu empresa: las he mirado y no he encontrado un cambio que las mejore con claridad.", "Los colores, la letra, las esquinas rectas, la barra de abajo del móvil y el modo oscuro: son los que decidiste."],
    count: "{in} entran, {out} no y {rest} por decidir", copy: "Copiar mi respuesta", copied: "Copiada", answer: "Tu respuesta", byHand: "No se ha podido copiar sola. Copia el texto:", close: "Cerrar",
    lines: { in: "Entran:", out: "No entran:", ask: "Tengo dudas:", "": "Sin decidir:" },
  },
};
