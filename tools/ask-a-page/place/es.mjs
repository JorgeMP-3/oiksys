// What the place says, on the screen and in the terminal of the agent: in Spanish.
const DAY = 86400000;
export default {
  list: {
    title: "Páginas de Agencia Tejado",
    lede: "Las que se han hecho aquí. Todo es de prueba, con datos inventados.",
    madeBy: (name) => `La hizo ${name}`,
    noPurpose: "Aún no pone para qué sirve",
    none: "Todavía no hay ninguna página. Pide una en el chat.",
    changed: (when) => {
      const now = new Date(), day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const days = Math.round((day(now) - day(when)) / DAY);
      const time = when.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
      return days === 0 ? `Hoy, ${time}` : days === 1 ? `Ayer, ${time}` : when.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
    },
  },
  missing: {
    title: "Esta página todavía no está",
    text: "Si te la están preparando, se abrirá sola en cuanto esté.",
    link: "Ver las páginas que hay",
  },
  trouble: { title: "Un momento", text: "La página vuelve sola en unos segundos." },

  // `./devkit crear`
  createUsage: 'Uso: ./devkit crear <nombre> [--titulo "…"] [--completo --alcance persona|herramienta|cliente]',
  created: (name, full) => `Hecha y lista para trabajar: herramientas/${name} (con sus paquetes).
Rellena en oiksys-modulo.json para qué sirve (descripcion) y quién la pide (dueno). Para enseñarla: ./show ${name}${full ? "\nsteps.mjs dice cómo se usa, paso a paso: cámbialo con la página. ./show lo hace en una copia antes de enseñarla." : ""}`,
  completeUsage: "Para añadir datos a una página: ./devkit crear <nombre> --completo --alcance persona|herramienta|cliente",
  cannotComplete: (name) => `Ya existe herramientas/${name}. Solo se pueden añadir datos a una página que aún no los guarda.`,
  conflict: (file) => `Ya existe ${file}. No se ha sustituido nada.`,
  completed: (name, saved) => `✔ ${name} ya tiene dónde guardar datos. La pantalla sigue igual. Conéctala a src/records.ts y enséñala con ./show ${name}.
Guardé la carpeta anterior en herramientas/${saved}.`,

  // ./show
  usage: "Uso: ./show <página> · ./show --back <página> (la versión de antes) · ./show --look <página> (solo las imágenes). Las páginas están en herramientas/.",
  noFolder: (name) => `No hay ninguna página herramientas/${name}. Se crea con ./devkit crear ${name} --titulo "…"`,
  steps: { install: "sus paquetes", types: "los tipos", tests: "sus pruebas", server: "las pruebas de su servidor", build: "montarla", start: "encenderla con lo que ya hay guardado", steps: "usarla, paso a paso", look: "abrirla" },
  failed: (step, seconds) => `✘ Ha fallado: ${step} (${seconds} s).`,
  stays: (version) => (version ? "En la dirección sigue la versión de antes, sin cambios." : "Todavía no se ve en la dirección."),
  shown: (title, version, seconds) => `✔ «${title}», versión ${version}, ya se ve (${seconds} s). Si está abierta, cambia sola.`,
  backTo: (title, version, name, saved) => `✔ «${title}» y su carpeta han vuelto a la versión ${version}. Lo escrito en ella sigue.
Guardé los cambios descartados en herramientas/${saved}. Para recuperarlos desde la carpeta del kit:
  ./inside mv -T --exchange herramientas/${saved} herramientas/${name} && ./show ${name}`,
  noBack: (name) => `No hay una versión anterior de ${name}.`,
  person: (name, from, sees) => `${name}, de ${from} · ve ${sees === 1 ? "1 cliente" : `${sees} clientes`}`,
  pictures: "Cómo se ve, para mirarla antes de hablar (persona, y al final en móvil):",
  noBrowser: "El navegador del sitio no responde. Prueba: ./inside systemctl status ask-a-page-browser",
  step: (line, code) => `En steps.mjs, línea ${line}: ${code}`,
  slowSteps: "Los pasos tardan más de 40 segundos.",
  onScreen: "Lo que había en la pantalla:",
  stepsPicture: (file) => `Cómo se veía: pictures/${file}`,
  loading: (person) => `Como ${person}, la página no termina de cargar.`,
  blank: (person) => `Como ${person}, la página sale en blanco.`,
  broken: (person) => `Como ${person}, la página falla al dibujarse.`,
  answers: (person, list) => `Como ${person}, su servidor falla: ${list}`,
  console: "Lo que dice el navegador:",
  card: (what) => `Falta decir en oiksys-modulo.json ${what}. Sale en la lista de páginas.`,
  cardPurpose: "para qué sirve (descripcion)",
  cardOwner: "quién la pide (dueno)",
  busy: "El sitio donde se ven las páginas no responde. Prueba: ./inside systemctl status ask-a-page",
};
