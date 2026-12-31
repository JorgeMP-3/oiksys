// What a person reads on the screen, in one place and in Spanish. The title of the browser tab is in index.html.
export default {
  title: "Mi herramienta",
  lede: "Guarda y consulta notas de tus clientes.",
  client: "Cliente",
  choose: "Elige uno",
  noClients: { title: "No ves ningún cliente", description: "Pide en Administración que te den acceso al que necesitas." },
  missing: (names: string[]) => `Aquí no puedes ver lo de ${new Intl.ListFormat("es").format(names)}.`,
  noAccess: { title: "No tienes acceso", description: "Pide el permiso en Administración si lo necesitas." },
  down: { title: "No disponible", description: "Vuelve a intentarlo." },
  none: { title: "Todavía no hay notas", description: "Añade la primera." },
  newNote: "Nueva nota",
  save: "Guardar",
  retry: "Reintentar",
  remove: "Eliminar",
  done: "Hecha",
  failed: "No se ha guardado. Vuelve a intentarlo.",
  old: "Ahora no se puede actualizar. Esto es lo último que se leyó.",
};
