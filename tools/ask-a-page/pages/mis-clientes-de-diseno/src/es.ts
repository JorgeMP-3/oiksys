// What a person reads on the screen, in one place and in Spanish. The title of the browser tab is in index.html.
export default {
  title: "Mis clientes de diseño",
  company: "Agencia Tejado",
  labels: (n: number) => (n === 1 ? "1 etiqueta" : `${n} etiquetas`),
  sheets: (n: number) => (n === 1 ? "en una hoja" : `en ${n} hojas`),
  print: "Imprimir",
  steps: "En papel A4. Recorta por la línea y pega cada una en su carpeta.",
  kind: "Dónde se pega",
  kinds: { cover: "En la tapa", spine: "En el lomo" },
  year: "Año",
  which: "Clientes",
  empty: "Elige al menos un cliente y aquí sale su etiqueta.",
  sheet: "Así sale la hoja",
  none: { title: "No llevas ningún cliente", description: "Cuando te den uno, aquí sale su etiqueta." },
  noAccess: { title: "No puedes ver los clientes", description: "Pide el permiso a quien lleva la agencia." },
  // OikSys writes the name of the installation in {marca}; `title` is what is read until then.
  down: {
    marca: "{marca} no responde ahora", title: "OikSys no responde ahora",
    description: "No es que no haya clientes: vuelve a intentarlo en un rato.",
  },
};
