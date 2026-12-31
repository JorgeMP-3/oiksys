// OikSys frame v1 · the Spanish text of what Inicio draws (home-view.js, home-beside.js). What the rows say is in es-work.js.
import { catalogue, phrase } from "./client-words.js";

const NUMBERS = ["", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const some = (n) => NUMBERS[n] ?? String(n), first = (text) => text[0].toUpperCase() + text.slice(1);

export default catalogue({
  waits: (n) => (!n ? "No te espera nada" : n === 1 ? "Te espera una cosa" : `Te esperan ${some(n)} cosas`), reading: "Leyendo lo que te espera…", waitsName: "Lo que te espera", replies: "Te han contestado",
  // Something could not be read, or there is more in another place: that nothing waits is not known. `apart`: all of it was left for later.
  unsure: "No se ve todo lo que te espera", apart: "Por ahora, nada más",
  arrived: (n) => (!n ? "Avisos" : n === 1 ? "Un aviso sin leer" : `${first(some(n))} avisos sin leer`), back: "Volver a lo que te espera",
  choose: "Elige uno para leerlo",
  walk: "para pasar de una a otra",
  // The line under each thing.
  needs: (name, days, day) => `${name} lo ${days < 0 ? "necesitaba" : "necesita"} ${day.replace(/^(era )?para /, "")}`,
  withdrew: (name, hour) => `${name ? `${name} lo` : "Se"} retiró a las ${hour}`,
  given: (name) => name.trim().split(/\s+/)[0],
  asks: (name, asks) => (name ? `${name} ${asks}` : first(asks)), words: (words) => `: «${words}»`, noted: (name) => `La apuntó ${name}`, expired: (day) => `Venció ${day.replace(/^era para /, "")}`, for: (day) => day[0].toUpperCase() + day.slice(1), at: (day, hour) => `${day}, a las ${hour}`,
  // An appointment whose hour is past: it can still be marked.
  pastName: "Su hora ya ha pasado", wasAt: (day, hour) => `Era ${day.toLowerCase()}, a las ${hour}`,
  urgent: "Urgente",
  // The one that leads: its name as it was written, and the day. One that ends its own sentence keeps it.
  lead: (name, day) => (!day ? name : /[.!?…]$/.test(name) ? `${name} ${day[0].toUpperCase()}${day.slice(1)}` : `${name}, ${day}`),
  yourWords: (day) => `Lo pediste ${day}`, theirWords: (name, day) => (name ? `Lo pidió ${name} ${day}` : `Se pidió ${day}`), since: (at) => (at ? at[0].toUpperCase() + at.slice(1) : ""),
  big: "Verlo en grande", answer: "Responder", later: "Más tarde", enter: "Intro", bring: "Traerlo de vuelta",
  // «Más tarde»: when it comes back.
  when: "¿Cuándo te lo vuelvo a enseñar?", moments: { afternoon: ["Esta tarde", "16:00"], tomorrow: ["Mañana", "9:00"], monday: ["El lunes", "9:00"] },
  laterName: "Más tarde", comesBack: (day, hour) => `Vuelve ${day}, a las ${hour}`, put: (day, hour) => `Te lo vuelvo a enseñar ${day}, a las ${hour}`, brought: "Vuelve a estar en la lista",
  sending: "Enviando tu respuesta…", sendingDone: "Enviando…", still: "Te sigue esperando",
  day: "Hoy", dates: (n) => (n === 1 ? "Una cita" : `${first(some(n))} citas`),
  namedTasks: (n) => !n ? "No tienes tareas a tu nombre" : n === 1 ? "Una tarea a tu nombre" : `${first(some(n))} tareas a tu nombre`,
  lateTasks: (n) => `${first(some(n))} tareas vencidas`,
  clients: phrase`Tus clientes`, allClients: (n) => `Ver los ${n}`,
  // What there is of a client, the first that is true.
  has: { date: (day, hour) => `Cita ${day}, a las ${hour}`, late: (day) => `Una tarea venció ${day.replace(/^era para /, "")}`, piece: (n) => (n === 1 ? "Una pieza te espera" : `${first(some(n))} piezas te esperan`), other: (n) => (n === 1 ? "Una cosa te espera" : `${first(some(n))} cosas te esperan`), nothing: "Aún no tiene piezas" },
  recent: (states) => (states.length && states.every((one) => /^aprobad/i.test(one)) ? "Aprobado desde ayer" : "Hecho desde ayer"), was: (state, day) => `${state} ${day}`,
  applications: "Aplicaciones", waiting: (n) => (n === 1 ? "Una te espera" : `${first(some(n))} te esperan`), all: "Todas las aplicaciones", allAbout: "Lo que pasa hoy en cada una", apart: "Se abre aparte",
});
