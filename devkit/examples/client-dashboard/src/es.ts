// What a person reads on the screen, in one place and in Spanish. The title of the browser tab is in index.html.
export default {
  label: "Herramienta del equipo",
  title: "Panel de cliente",
  lede: "Campañas, resultados y piezas del cliente.",
  client: "Cliente",
  period: "Periodo",
  periods: { last_7_days: "7 días", last_30_days: "30 días", month: "Este mes" },
  noClients: { title: "No ves ningún cliente", description: "Cuando te den acceso a alguno, aparecerá aquí." },
  noAccess: { title: "No tienes acceso a estos datos", plane: "No tienes acceso a Plane", description: "Pide el permiso en Administración si lo necesitas." },
  down: { title: "OikSys no responde ahora", description: "Vuelve a intentarlo en un rato." },
  tabs: { ads: "Anuncios", crm: "Resultados del CRM", plane: "Piezas en Plane" },
  ads: {
    none: "No hay datos de anuncios", previous: "Anterior", current: "Actual",
    spend: "Gasto", leads: "Leads", costPerLead: "Coste por lead",
    leadsByPeriod: "Leads por periodo", noFigures: "No hay cifras para el gráfico.",
  },
  crm: {
    none: "No hay resultados del CRM", separateSources: "Las fuentes pueden repetir leads; se muestran por separado.",
    leads: "Leads", appointments: "Citas", sales: "Ventas",
  },
  work: {
    none: "No hay piezas en Plane", noDetail: "No hay detalle de esta pieza",
    detail: "Detalle de la pieza", detailDescription: "Información de Plane para esta pieza.", state: "Estado",
  },
};
