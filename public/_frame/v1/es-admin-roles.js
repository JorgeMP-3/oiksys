import { agree, clientText, invited } from "./client-words.js";

const count = n => ["Ninguna", "Una", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"][n] ?? String(n);
const upper = text => text.replace(/^./, c => c.toUpperCase());
const say = new Map([
  ["Ver", "ven"], ["Editar", "editan"], ["Borrar", "borran"], ["Usar", "la usan"],
  ["Leer", "leen"], ["Escribir", "escriben"], ["Ver mis tareas", "ven sus tareas"], ["Ver anuncios", "ven anuncios"],
  ["Ver las piezas", "ven las piezas"], ["Subir piezas y versiones", "suben piezas y versiones"], ["Aprobar o pedir cambios", "aprueban o piden cambios"],
  ["Ver citas", "ven las citas"], ["Apuntar y anular citas", "apuntan y anulan citas"], ["Decir que ha llegado", "dicen quién ha llegado"],
]);

export default {
  title: role => `Lo que da el puesto de ${role}`,
  compare: "Los puestos, uno al lado de otro", give: "Dar otra aplicación", closed: "No la abren",
  scope: clientText("De qué clientes"), all: agree("De todos", "De todas"), some: agree("De algunos", "De algunas"),
  seeClients: (n, all) => !n ? clientText("No ven ningún cliente") : n === 1 ? clientText("Ven un cliente")
    : (all ? agree("Ven los ", "Ven las ") : "Ven ") + count(n).toLowerCase(),
  levels: { full: "Lo ven entero", partial: "Ven una parte", none: "No lo ven" },
  changing: (n, names, agents, mine) => mine ? "Lo que cambies aquí te cambia a ti" + (agents ? " y a tus agentes." : ".")
    : `Lo que cambies aquí ${n === 1 ? "le" : "les"} cambia a ${n > 5 ? "las " + count(n).toLowerCase() + " personas que lo tienen" : names}${agents ? n === 1 ? " y a sus agentes" : ", y a sus agentes" : ""}.`,
  more: n => `y ${n} más`,
  personal: "Cada persona conserva lo que se le ha dado o quitado solo a ella.",
  takesRest: name => `Si quitas «${name}», se quitan también las demás.`,
  actions: names => upper(new Intl.ListFormat("es").format(names.every(name => say.has(name)) ? names.map(name => say.get(name)) : names)),
  upper,

  ofRole: (n, role) => count(n) + (n < 2 ? " persona tiene" : " personas tienen") + " el puesto de " + role,
  opens: (n, apps, all, personal) => {
    if (n === null) return apps ? "Abre" : "Sin aplicaciones";
    if (personal || !n) return clientText(apps ? "Cada uno ve sus clientes, y abre" : "Cada uno ve sus clientes");
    const what = n === 1 ? clientText("Ve un cliente")
      : (all ? agree("Ve los ", "Ve las ") : "Ve ") + count(n).toLowerCase() + clientText(" clientes");
    return what + (apps ? " y abre" : "");
  },
  administrates: "Administra", adminNote: "Invita, da permisos y quita accesos",
  ownerNote: "Los propietarios administran siempre.",
  second: "Segundo factor al entrar", secondNote: "Un código o una llave, además de la contraseña", required: "Siempre, para quien administra",
  outside: "De fuera", noRole: "Sin puesto, cada uno ve solo lo suyo", enter: "Pueden entrar",
  guestPlane: "Solo cambia su entrada en OikSys. Su cuenta de Plane sigue igual.",
  guestNote: invited("Clientes y proveedores, con su cuenta de OikSys", "Personas invitadas, con su cuenta de OikSys"),
  others: "Otros ajustes", see: "Ver lo que da", change: "Cambiar lo que da", soon: "Más adelante",
};
