// What the simulator writes on the screen and in the terminal: in Spanish. The browser part (shell/shell.js and
// blocks.js) reads this same file from /_sim/es.mjs.
export default {
  // The control page, /_sim/
  title: "Simulador de OikSys",
  synthetic: "Datos sintéticos. Nada de esto es real.",
  testPerson: "Persona de prueba",
  now: " ← ahora",
  noSession: "Sin sesión",
  faults: "Fallos",
  fault: {
    ninguno: "Todo responde",
    identidad: "La identidad o los permisos no responden (503 en todo)",
    crm: "El CRM no responde (503 en crm.resultados)",
    servidor: "El servidor de la herramienta no responde",
    desactualizada: "La vista previa de una acción ha cambiado",
  },
  tools: "Herramientas",
  noTools: "Ninguna. Pasa su carpeta al arrancar.",
  toLookAt: "Para mirar",
  identity: "La identidad firmada que recibe Anuncios ahora",
  identityNote: "Esto lo ve el módulo, nunca el navegador. Aquí se enseña para aprender.",
  publicKey: "La clave pública de esta sesión",
  catalogue: "El catálogo",
  back: "Volver",

  // The test people (people.json)
  people: {
    ana: { name: "Ana (prueba)", explanation: "Ve los cuatro clientes y sus piezas de Plane; puede editar Anuncios en Nortelia y en CRM ve Nortelia." },
    bruno: { name: "Bruno (prueba)", explanation: "Ve un solo cliente y no tiene permiso de Plane: plane.encargos le da 403." },
    carla: { name: "Carla (prueba)", explanation: "Del equipo, pero sin ningún cliente: listas vacías y 404. Sirve para probar «sin permiso no se ve nada»." },
    ines: { name: "Inés (prueba)", explanation: "Ve el nombre y la referencia de Cala Surna en Clientes. No tiene acceso a sus aplicaciones." },
    invitado: { name: "Empresa invitada (prueba)", explanation: "Una empresa cliente invitada: las herramientas y Anuncios solo atienden al equipo, así que le dan 403." },
  },

  // The bar beside a tool (shell/shell.js)
  brand: "OikSys · simulador",
  change: "Cambiar persona o fallo",
  theme: "Claro / oscuro",
  person: (name, role) => `${name} · ${role ?? "empresa cliente"}`,
  withFault: (fault) => ` · fallo: ${fault}`,
  block: (title) => `Bloque: ${title}`,

  // The page of a block, /__bloques/… (blocks.js)
  blocksTitle: "Simulador de bloques",
  whichTool: "Hay varias herramientas: usa /__bloques/<herramienta>/<lugar>/<id>.",
  chooseClient: "Cliente sintético",
  size: "Tamaño",

  // Actions: what their dialog says
  mark: { title: "Marcar un elemento sintético", summary: "Marcar el elemento de prueba", done: "Elemento sintético marcado" },
  comment: {
    title: "Comentar un anuncio",
    label: "Comentario",
    summary: (ad, client) => `Comentar el anuncio «${ad}» de ${client}`,
    done: (ad) => `Comentario creado en «${ad}»`,
  },

  // The server of a full module, when `comprobar` starts it apart
  moduleLate: "el módulo no arrancó a tiempo",
  moduleEnded: "el módulo terminó antes de arrancar",
  moduleStateLate: "el módulo no dio su estado a tiempo",

  // The company of a file (company.mjs)
  companyWrong: (what) => `La empresa inventada (company.json) no se puede leer: mira «${what}».`,

  // The bar over a page that somebody is trying (bar.mjs)
  bar: {
    label: "Vista de prueba",
    now: "La ves como",
    who: (name, from) => (from ? `${name}, de ${from}` : name),
    others: "Verla como",
    notice: "Es una prueba con datos inventados",
    fresh: "Hay una versión nueva. Verla",
  },

  // What stopped in the frame of a tool (../frame/es.js), in the terminal
  stopped: (text) => `  ⚠ ${text}`,

  // Real data (real.mjs)
  realData: (token) => `Datos reales con los permisos de quien creó este token (${token}…)`,
  tokenFile: "El fichero del token debe ser tuyo y tener permisos 0600.",
  tokenFormat: "El token personal no tiene el formato esperado.",
  onlyReads: (id) => `Con datos reales solo se lee, y ${id} es una acción: pruébala con el simulador, sin OIKSYS_REAL.`,
  notInCatalogue: "El manifiesto contiene una capacidad que no está en el catálogo.",

  // The terminal
  running: (url) => `Simulador de OikSys en ${url}/_sim/ · datos sintéticos · Ctrl+C para parar`,

  // The invented data (data.mjs). Each client has its own trade.
  data: {
    clients: {
      norte: "Óptica Nortelia (sintético)",
      sur: "Hotel Cala Surna (sintético)",
      levante: "Panadería Calamiga (sintético)",
      centro: "Academia Trazal (sintético)",
    },
    brands: { "marca-a": "Marca A", "marca-b": "Marca B", "marca-c": "Marca C", "marca-d": "Marca D", "marca-e": "Marca E", "marca-f": "Marca F" },
    activities: { vn: "Catálogo", vo: "Promoción", posventa: "Seguimiento" },
    models: ["Carrusel", "Historia", "Vídeo", "Foto", "Banner"],
    offers: ["Oferta del mes", "Lanzamiento", "Novedades", "Campaña de invierno", "Evento"],
    account: (client) => `Cuenta ${client}`,
    ad: (activity, model, offer) => `${activity} · ${model} · ${offer} (sintético)`,
    workItem: (activity, offer) => `Pieza sintética · ${activity} · ${offer}`,
    piece: "Pieza de ejemplo",
    // The company of a file (company.mjs) says that it is invented in its bar, not in each name.
    companyAd: (activity, model, offer) => `${activity} · ${model} · ${offer}`,
    companyWorkItem: (activity, offer) => `${activity} · ${offer}`,
  },
};
