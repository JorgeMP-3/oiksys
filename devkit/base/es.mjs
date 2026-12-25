// What `pnpm dev` says in the terminal. Written by the kit (./devkit preparar): do not edit by hand.
export default {
  realData: "  Datos reales: solo se leen capacidades del manifiesto con el token personal.",
  simulator: (url) => `  Simulador de OikSys en ${url}/_sim/ (personas de prueba y fallos)`,
  portBusy: (port) => `El puerto ${port} está ocupado. Detén el simulador anterior o elige otro puerto con OIKSYS_SIM_PUERTO.`,
  sameSimulator: (url) => `  Uso el simulador que ya corre en ${url}`,
  unpublished: "  Con capacidades que solo tiene el simulador (--no-publicadas): esta herramienta no se puede proponer.",
  unpublishedBuild: "Con --no-publicadas la herramienta solo funciona en pnpm dev. Ejecuta devkit preparar sin esa opción antes del build.",
  route: "oiksys-modulo.json: ruta tiene que ser /m/<nombre>/",
  blockDocument: (file) => `oiksys-modulo.json: el documento de un bloque («${file}») tiene que ser un fichero de la herramienta, sin espacios ni «..»`,
  tool: (url) => `  Tu herramienta: ${url}`,
};
