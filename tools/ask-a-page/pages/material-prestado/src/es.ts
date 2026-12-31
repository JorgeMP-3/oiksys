// What a person reads on the screen, in one place and in Spanish. The title of the browser tab is in index.html.
import { daysBetween } from "./logic";

const format = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`));
/** As somebody would say it: «ayer», «el lunes», «el 8 de enero». */
function said(day: string, today: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return "hoy";
  if (n === 1) return "mañana";
  if (n === -1) return "ayer";
  if (Math.abs(n) < 7) return `el ${format(day, { weekday: "long" })}`;
  return `el ${format(day, { day: "numeric", month: "long" })}`;
}

export default {
  title: "Material prestado",
  // The team is written here by hand: a page cannot ask OikSys who works in the company.
  team: ["Marta", "Jorge", "Luis", "Nora", "Bea"],
  exact: (day: string) => format(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  with: (who: string, from: string, today: string) => (from === today ? `Está con ${who} desde hoy` : `Está con ${who} desde ${said(from, today)}`),
  due: (until: string | null, today: string) => {
    if (!until) return "Sin día de vuelta";
    return until < today ? `Tenía que volver ${said(until, today)}` : `Vuelve ${said(until, today)}`;
  },
  returned: "Ya está de vuelta",
  returnedOf: (what: string) => `${what}: ya está de vuelta`,
  others: "También está fuera",
  allIn: { title: "Está todo en la agencia", description: "Cuando alguien se lleve algo, aquí se ve quién lo tiene y cuándo vuelve." },
  inPlace: "En la agencia",
  broughtBy: (who: string, back: string, today: string) => `Volvió ${said(back, today)}, con ${who}`,
  take: "Me lo llevo",
  takeOf: (what: string) => `Me llevo: ${what}`,
  form: "Apuntar un préstamo",
  what: "Qué",
  whatExample: "La cámara, el trípode…",
  who: "Quién se lo lleva",
  until: "Hasta cuándo",
  save: "Apuntarlo",
  isOut: (what: string, who: string) => `${what} está con ${who}. Primero tiene que volver.`,
  change: "Cambiar",
  changeOf: (what: string) => `Cambiar el día de vuelta de ${what}`,
  remove: "Borrar el apunte",
  sure: "¿Lo borro? No se puede deshacer.",
  yes: "Sí, borrar",
  no: "No",
  done: "Listo",
  failed: "No se ha guardado. Lo que has escrito sigue aquí: vuelve a intentarlo.",
  retry: "Reintentar",
  noAccess: { title: "No tienes acceso", description: "Pide el permiso a quien lleva la agencia." },
  down: { title: "Ahora no se puede leer", description: "Lo apuntado sigue guardado. Vuelve a intentarlo en un momento." },
};
