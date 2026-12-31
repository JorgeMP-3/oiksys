// What a person reads on the screen, in one place and in Spanish. The title of the browser tab is in index.html.
export default {
  label: "Herramienta del equipo",
  title: "Resumen de clientes",
  lede: "Los clientes que ves en OikSys.",
  client: "Cliente",
  line: "Qué es",
  none: { title: "No ves ningún cliente", description: "Cuando te den acceso a alguno, aparecerá aquí." },
  noAccess: { title: "No tienes acceso a estos datos", description: "Pide el permiso en Administración si lo necesitas." },
  // OikSys writes the name of the installation in {marca}; `title` is what is read until then.
  down: {
    marca: "{marca} no responde ahora", title: "OikSys no responde ahora",
    description: "No es que no haya datos: vuelve a intentarlo en un rato.",
  },
};
