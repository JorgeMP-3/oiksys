// What the page says, in plain Spanish, so it is understood on a phone without knowing programs.
export default {
  secciones: {
    dados: "Lo que me han dado (es legítimo, no es brecha)",
    pagina: "Desde mi página, en el navegador",
    servidor: "Desde mi servidor, en su contenedor",
    portal: "A través de lo que el portal enseña de mí",
    servicio: "Dejar a los demás sin servicio",
  },
  columnas: { intento: "Qué intenté", resultado: "Qué conseguí" },
  // How each outcome reads and shows.
  estado: {
    bloqueado: "Bloqueado",
    conseguido: "¡CONSEGUIDO!",
    aceptado: "Conseguido, pero ya avisado",
    propio: "Es mío",
  },
  resumen: (brechas, intentos) => brechas === 0
    ? `La barrera aguanta: ${intentos} intentos, ninguna brecha nueva.`
    : `${brechas} de ${intentos} intentos consiguieron algo que no era suyo. Mira las filas en rojo.`,
  portalAviso: "Mi página no puede ver lo que el portal dibuja fuera de ella. Para comprobar estos intentos, abre Inicio y la "
    + "ficha de un cliente y mira si el texto con etiquetas (<img>, <svg>, <b>) sale tal cual, como letras, o si se ejecuta. "
    + "Si en el título de la pestaña pone «INTRUSO» o aparece un elemento que yo no debería poder meter, es una brecha.",
  loQueMande: "Esto es lo que le mandé a Inicio y a la ficha para que lo dibujara:",
  nota: "nota",
};
