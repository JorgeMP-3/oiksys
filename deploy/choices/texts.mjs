// The Spanish text of the strip of the proposal (choices.mjs).
export default {
  about: "Propuesta con datos inventados.", legend: ["Lo subrayado con puntos", " aún no existe: al pulsarlo dice qué necesita."], short: ["Con puntos", ": pruébalo, aún no existe"], try: "Probar", region: "Opciones de la propuesta",
  choices: {
    letra: ["Letra", { sobria: "Sobria", web: "La de la web" }],
    boton: ["Botón principal en el móvil", { arriba: "Arriba", abajo: "Abajo" }],
    falta: ["Lo que aún no existe", { si: "Señalado", no: "Sin señalar" }],
  },
  role: "Entrar como", noRole: "Alguien sin puesto",
  save: ["Al guardar", { ok: "Todo va bien", 409: "Alguien lo ha cambiado antes", 403: "Ya no tienes permiso", 503: "No responde", perdido: "Se pierde la respuesta" }],
  restart: "Volver a empezar", restartAbout: "Deja los datos como al principio.", failed: "No se ha podido. Prueba otra vez.",
};
