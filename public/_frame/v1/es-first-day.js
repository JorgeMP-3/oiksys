// OikSys frame v1 · the Spanish text of somebody's first days in Inicio (first-day.js, first-day-view.js).
import { catalogue, phrase } from "./client-words.js";

const NUMBERS = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"], some = (n) => NUMBERS[n] ?? String(n);
const first = (text) => text[0].toUpperCase() + text.slice(1);
// What somebody did, after the moment and when it has just been.
const DID = { up: ["subió", "subir"], approved: ["aprobó", "aprobar"], change: ["pidió un cambio en", "pedir un cambio en"], wrote: ["apuntó", "apuntar"], confirmed: ["confirmó", "confirmar"] };

export default catalogue({
  /** `by`: the one person who gave all of them. */
  title: (n, by) => (by ? (n === 1 ? phrase`${by} te ha dado un cliente` : phrase`${by} te ha dado ${some(n)} clientes`) : n === 1 ? phrase`Empiezas con un cliente` : phrase`Empiezas con ${some(n)} clientes`),
  invited: (name) => `Te ha invitado ${name}`, when: first, all: (n) => `Ver los ${n}`,
  // The line under each client, the first that is true.
  piece: (day) => `Una pieza, ${day}`, approved: (name, day) => `${name} aprobó esta ${day}`,
  team: "Con quién vas a trabajar",
  date: (hour, what) => `A las ${hour}: ${what}`,
  /** `ago`: empty when it was long ago, and "now" when it has just been. */
  did: (did, name, ago) => (ago === "now" ? `Acaba de ${DID[did][1]} «${name}»` : `${ago ? `${first(ago)} ${DID[did][0]}` : first(DID[did][0])} «${name}»`),
  gives: "Administra. Si te falta algo, pídeselo", askable: phrase`Puedes preguntarle por tus clientes`,
  you: "Y tú", photo: ["Pon tu foto", "Hoy te ven con tus iniciales"], agent: ["Conecta tu agente", "Lee lo que tú ves y te propone. Decides tú"],
  /** Whoever says which account is theirs. Their own part is said by the application. */
  repairs: (name) => (name ? `Lo arregla ${name}, que administra` : "Lo arregla quien administra"),
  calm: "Hoy no te espera nada. Lo que te pidan saldrá en esta columna.", will: "Lo que te pidan saldrá en esta columna.",
  dates: (n) => (n === 1 ? phrase`Una cita de tus clientes` : phrase`${first(n === 1 ? "una" : some(n))} citas de tus clientes`),
  known: "Lo último que sabemos de ellos", confirmed: (name, day) => (name ? `Lo confirmó ${name} ${day}` : `Se confirmó ${day}`),
});
