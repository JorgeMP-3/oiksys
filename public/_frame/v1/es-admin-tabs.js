import { catalogue } from "./client-words.js";

const count = n => ["Ninguna", "Una", "Dos", "Tres", "Cuatro", "Cinco", "Seis"][n] ?? String(n);
const people = n => n === 1 ? "Una persona" : count(n) + " personas";
export default catalogue({
  search: "Plane, Luis, citas…", filter: "Buscar una aplicación o un responsable", all: "Todas", manual: "A mano",
  ifLeaving: "Si alguien se va, se lo quita", closed: names => names + ", en el momento",
  headline: (n, m) => "Si alguien se va, " + (n === 1 ? "una se cierra sola" : count(n).toLowerCase() + " se cierran solas") + (m ? " y " + count(m).toLowerCase() + " a mano" : ""),
  onlyManual: n => n === 1 ? "Si alguien se va, una se cierra a mano" : "Si alguien se va, " + count(n).toLowerCase() + " se cierran a mano",
  empty: "Añade el enlace de una aplicación.", noMatch: "No hay aplicaciones que coincidan.", link: "Un enlace", add: "Añadir",
  why: { integrated: "OikSys decide quién entra", connected: "Decide Plane y OikSys lo mira", link: "OikSys solo las abre" },
  unknown: "OikSys no sabe quién está dentro", nobody: "Nadie tiene permiso", permitted: "Con permiso en OikSys",
  still: name => name + " sigue dentro", check: name => "Falta comprobar si sigue dentro " + name,
  mine: "Respondes tú", responsible: name => "Responde " + name, change: "Cambiar", choose: "Quién responde de esta aplicación",
  later: "El cambio vale para las próximas bajas. Las que ya están abiertas siguen a cargo de la misma persona.",
  text: "Escribir un nombre o un equipo", saved: "Guardado para las próximas bajas.", removed: "Enlace quitado.",
  stale: "Ha cambiado la lista o la persona. Revisa los datos antes de volver a guardar.", refresh: "Volver a leer", pending: "Guardando…",
  on: "También entran los agentes", off: "Parada para los agentes", allAgents: "Qué ha hecho cada uno", connected: "Conectados",
  ended: "Cortados", of: name => "El de " + name, last: when => "Entró " + when,
  allowed: names => "Los agentes pueden entrar en " + names, stopped: names => "Ningún agente entra en " + names,
  none: "No hay programas para los agentes", stop: name => "Parar " + name + " para todos los agentes",
  resume: name => "Volver a dejarles " + name, stoppedBy: (name, when) => name + " lo paró " + when, stoppedAt: when => "Parado " + when,
  agentsLose: name => "Si lo paras, ningún agente entra en " + name, unfinished: "Ni termina lo que tenga a medias",
  stays: "Las personas lo siguen usando", same: "Para ellas no cambia nada", wait: "Lo que ya habían propuesto espera",
  expiry: "Se puede descartar. A las 24 horas de pedirlo, caduca.", hours: "24 h", waits: "Espera",
  neither: names => names.join(" ni en "), grants: "Cada agente usa solo lo que le deja su persona.", past: "Las decisiones de cada agente se conservan.",
  edit: "Editar el enlace", chooseAgain: "Revisa la lista actual antes de volver a elegir.", unknownConfig: "No se ha podido leer el estado de los programas.",
  active: "Las personas conectadas", unavailable: "No se ha podido leer quién está en el equipo.",
  ofRole: (n, role) => people(n) + (n === 1 ? " tiene" : " tienen") + " el puesto de " + role,
});
