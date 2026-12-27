// The words of the proposals of the sample «antes y después» (better.js). When one goes in, its words go to the file of its page.
import { clientText } from "./client-words.js";

export default {
  client: {
    name: "Lo que hay pendiente", jump: "Ir a una parte de la ficha", none: "Nada pendiente, ni tuyo ni del equipo.", reading: "Todavía se está leyendo lo que te toca. Puede faltar algo aquí.", unread: "No se ha podido leer todo lo que te toca. Puede faltar algo aquí.", more: clientText("Puede haber más de este cliente."), where: "Verlo en Inicio", yours: "Te toca", passed: "Ya registrado", others: "Espera a otra persona", arrived: "Aviso", later: "Más tarde", rest: (n) => `Ver ${n} más`,
  },
  reading: "Leyendo el resto…",
  groups: { first: "Lo primero", passed: "Ya registrado", shared: clientText("Con otros clientes") },
  filter: { all: clientText("Todos los clientes"), label: clientText("Ver lo de un cliente"), sum: (all, own, shared) => `Te tocan ${all}: ${own} solo ${clientText("de este cliente")} y ${shared} ${clientText("con otros clientes")}.` },
  said: { page: "Ver ficha" },
  who: { change: "cambiar quién lo lleva" },
  where: { apps: "Una aplicación", app: "Qué falla", oiksys: "OikSys", unsure: (name) => `${name}, o no lo sé`, line: (name) => `Aplicación: ${name}` },
  people: { filter: "Nombre o puesto", noMatch: "Nadie con ese nombre ni ese puesto.", failed: "Enviar otra vez", role: "Dar un puesto" },
  find: { do: "Crear", recent: "Lo último que has abierto", todo: "Nuevo pendiente", person: "Invitar a alguien", problem: "Contar un problema" },
  kept: { wait: "Tu menú ha cambiado. Lo que has escrito sigue aquí.", stays: "Tu menú ha cambiado. Lo que tenías aquí sigue como estaba." },
  figures: {
    platform: (id) => ({ meta: "Meta", google: "Google", tiktok: "TikTok", linkedin: "LinkedIn", microsoft: "Microsoft" }[String(id ?? "").toLowerCase()] ?? (id || null)),
    apart: "Cada plataforma cuenta los leads a su manera: no se suman.",
    partial: (from, to) => `Son solo del ${from} al ${to}, no de todo el periodo: no se comparan.`, partialBefore: (from, to) => `Las de antes son solo del ${from} al ${to}: no se comparan.`,
    noTotal: "El CRM no ha dado el total. Cada fuente va por separado, porque pueden repetir personas.", bySource: "Cada fuente por separado", see: "Ver solo esta",
    ads: (n) => (n > 0 ? `${n} leads más` : n < 0 ? `${-n} leads menos` : "los mismos leads"), whole: (moved) => `Es todo lo que ha entrado. Por los anuncios, ${moved}.`, leads: (n) => `${n} de anuncios`,
    unsure: "sin comparar", least: "al menos", causes: "Con días sin datos no se sabe cuánto ha cambiado cada una.",
    only: (from, to) => `solo ${from} – ${to}`,
    says: (list) => { const said = list.map(([name, n]) => `${name}, ${n > 0 ? `${n} leads más` : n < 0 ? `${-n} leads menos` : "igual"}`); return `${said.slice(0, -1).join("; ")}${said.length > 1 ? "; " : ""}${said.at(-1)}.`; },
  },
};
