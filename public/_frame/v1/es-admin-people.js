// OikSys frame v1 · the Spanish text of «Personas»: the list (admin-people.js), one person (admin-person.js) and somebody who leaves
// (admin-gone.js). What it shares with the rest of Administración is in es-admin.js, and what the server answers of a departure, in es-departures.js.
import { agree, catalogue, clientText, phrase } from "./client-words.js";
import { isCompany } from "./known-topics.js";

const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${/^h?i(?![aeou])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);
const WORDS = ["ninguna", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const small = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const big = (text) => String(text).charAt(0).toUpperCase() + String(text).slice(1), them = (n) => (n === 1 ? agree("lo", "la") : agree("los", "las"));
/** Up to ten, a number is said in words. */
const said = (n) => WORDS[n] ?? n;
const theClients = (n) => (n === 1 ? agree("el único", "la única") + clientText(" cliente") : `${agree("los", "las")} ${said(n)}${clientText(" clientes")}`);
function visibleToRole({ list: clients, offices }) {
  const scope = offices.map(one => one.name);
  if (clients.length) scope.unshift(theClients(clients.length));
  return scope.length ? "ve " + list(scope) : `no ve ${agree("ningún", "ninguna")}${clientText(" cliente")}`;
}
/** A handover or a change in the record may include both clients and the office. */
function namedClients(names, many, limit = 1) {
  const clients = names.filter(name => !isCompany(name));
  return clients.length <= limit ? list(names) : list([many(clients.length), ...names.filter(isCompany)]);
}
const theirClients = names => namedClients(names, n => `Sus ${said(n)}${clientText(" clientes")}`);
const back = "Recupera su puesto y lo que veía. Quien haya recibido sus clientes conserva el acceso.";
const thisClient = agree("este", "esta") + clientText(" cliente"), it = agree("lo", "la"), aNew = agree("uno nuevo", "una nueva");

/** An application names what it does for whoever uses it, «Ver mis tareas»: said of somebody else, they are theirs. */
const theirs = (text) => text.replace(/\bmis\b/g, "sus").replace(/\bmi\b/g, "su");

export default catalogue({
  list, small, theirs,
  title: "Personas", only: { all: "Todas", team: "Equipo", outside: "Fuera" }, which: "A quién se ve", find: "Busca a alguien, su puesto o lo que espera", example: (words) => `${words.join(", ")}…`,
  none: "Nadie con eso.", mail: "Un correo", invite: "Invitar", you: "tú",
  groups: { asks: (n) => (n > 1 ? "Te esperan" : "Te espera"), team: "Equipo", invited: "Aún no han entrado", guests: "De fuera del equipo", agents: "Agentes de la empresa", out: "Ya no están" },
  waits: { out: (names) => `Falta quitarle ${list(names)}`, unknown: "¿Es del equipo o de fuera?", role: "Falta darle un puesto", failed: "Su invitación no ha salido", departure: "Falta cerrar su acceso en Plane", invalid: "Tiene un permiso que no se entiende",
    plane: (name) => `Sigue en ${name}, en Plane`, maybe: (name) => `Puede que siga en ${name}, en Plane`, hidden: "Puede que siga en un proyecto de Plane" },
  line: { out: "No puede entrar", unsure: "no se sabe si ha entrado", guest: "Solo ve lo suyo", sent: (when) => `Invitación enviada ${when}`, can: (what) => `y puede ${what}`, canMany: (n) => `y ${said(n)} permisos más`, without: (what) => `sin ${what}`, withoutMany: (n) => `sin ${said(n)}${clientText(" clientes")}`, less: (n) => `menos en ${said(n)} aplicaciones`, in: (what, app) => `${small(what)} en ${app}` },
  until: (days, day, hour) => `${days === 0 ? "hoy" : days === 1 ? "mañana" : `el ${day}`} a ${hour.startsWith("1:") ? "la" : "las"} ${hour}`,
  cancel: "Anular", ofInvite: (name) => `la invitación de ${name}`,

  // ── Somebody who does not come in any more ──
  gone: {
    name: (name) => `${name} ya no entra en OikSys`, you: (when) => `Le quitaste el acceso ${when}`, who: (who, when) => `${who} le quitó el acceso ${when}`, since: (when) => `Sin acceso desde ${when}`,
    left: (first, names) => `Falta sacar a ${first} de ${list(names)}`, clear: (first) => `${first} ya está fuera de todo`, unread: (first) => `${first} ya no entra`, next: (name) => `Siguiente: ${name}`,
    inside: "Sigue dentro", looked: (when) => `Mirado en Plane ${when}`, notYet: "Nadie lo ha mirado aún", looks: "OikSys lo mira en Plane", unknown: "No se ha podido mirar", maybe: (when) => `Desde ${when}. Puede que siga dentro`,
    manual: "Nadie ha dicho que esté fuera", cannot: "OikSys no puede mirarlo", key: "OikSys ya no puede usar su clave", account: (name) => `Si tiene cuenta en ${name}, ciérrala allí`, reading: "Mirando en Plane…",
    yours: "Se lo quitas tú", by: (who) => `Se lo quita ${who}`, pending: (when) => `Pendiente desde ${when}`,
    take: (name) => `Quitárselo en ${name}`, look: "Volver a mirar", seen: "Lo he visto: está fuera", done: "Ya está fuera", lookAt: (name) => `si sigue en ${name}`, of: (name) => name,
    out: "Ya está fuera", plane: (when) => `Lo ha dicho Plane, ${when}`, markedYou: "Lo marcaste tú", marked: (who) => `Lo marcó ${who}`, holding: "Se guarda en unos segundos",
    closed: (when) => `Cerrado ${when}`, agent: "Su agente", yes: "Cerrado", stays: ["Lo que hizo se queda", "Con su nombre. Su foto se ha borrado."],
    back: "Si vuelve", backAll: `${back} La foto y el agente tendrá que ponerlos otra vez.`, backPhoto: `${back} La foto tendrá que ponerla otra vez.`, give: "Devolverle el acceso",
  },
  // ── Before pressing ──
  leaves: {
    title: (first) => `${first} se va`, yes: "Quitarle el acceso", no: "Ahora no", closes: "Se cierra al pulsar", devices: "En todos sus ordenadores y en su teléfono", agent: (first) => `No vuelve aunque ${first} vuelva`,
    stays: "Sigue abierto hasta que alguien se lo quite", looks: "OikSys mirará si ya está fuera", key: "OikSys dejará de usar su clave. La cuenta sigue allí", none: "OikSys no conoce ningún otro programa que tenga que cerrar alguien.", more: "Los demás programas se apuntan en Aplicaciones", unread: "No se ha podido leer si tiene cuenta en algún programa más.",
  },

  // ── The clients that are left with nobody ──
  alone: {
    title: (names) => (names.length === 1 ? `${names[0]} se queda sin nadie` : `${namedClients(names, n => big(said(n)) + clientText(" clientes"))} se quedan sin nadie`),
    // `admins`: whether only whoever looks administers and sees them, somebody else too, or nobody.
    before: (first, n, admins) => ({ me: `Solo ${them(n)} veis ${first} y tú, que administras.`, some: `Solo ${them(n)} ven ${first} y quien administra.`, none: `Solo ${them(n)} ve ${first}.` })[admins],
    after: (n, admins) => ({ me: `Solo ${them(n)} ves tú, que administras.`, some: `Solo ${them(n)} ve quien administra.`, none: `No ${them(n)} ve nadie.` })[admins],
    whom: (n) => `¿A quién se ${them(n)} das?`, more: (n) => `y ${n} más`, faces: "A quién se da",
    app: (label, actions) => `${label} (${list(actions.map(action => small(theirs(action))))})`,
    access: (first, apps, names, separate, done) => {
      const card = names.length === 1 ? "la ficha y los datos de contacto" : "las fichas y los datos de contacto";
      if (!first) return apps.length ? `También puede usar ${list(apps)}.` : `Ve ${card}.`;
      const subject = separate ? `Para ${list(names)}, ${first}` : first;
      return `${subject} ${done ? "ve" : "verá"} ${card}${apps.length ? ` y ${done ? "puede" : "podrá"} usar ${list(apps)}` : ""}.`;
    },
    copy: (from, client, to) => `${to ? `Para ${to}, lo` : "Lo"} mismo que tenía ${from} en ${client || thisClient}`,
    rest: "Lo demás, solo si lo marcas:",
    outside: "Quien administra el proyecto de Plane o el canal de Slack da el acceso allí.",
    confirm: n => n === 1 ? clientText("Quitarle el acceso y dar el cliente") : clientText("Quitarle el acceso y dar los clientes"),
    moved: "Algo ha cambiado. No se ha hecho el reparto. Revísalo y vuelve a elegir.",
    unconfirmed: "No se ha podido comprobar quién ve la ficha.",
    gone: (first, agent) => `${first} ya no entra en OikSys${agent ? ", ni su agente" : ""}`,
    given: (names, people) => `${theirClients(names)} ${them(names.length)} ${people.length === 1 ? "ve" : "ven"} ${list(people)}`,
    notGiven: (names) => (names.length === 1 ? `${names[0]} sigue sin nadie.` : `${theirClients(names)} siguen sin nadie.`),
    offer: (first, names) => `Dar ${namedClients(names, theClients)} a ${first}`, did: (first, names) => `${first} ya ve ${namedClients(names, theClients)}`,
  },

  /** Under the list: who has in an application a client that is not in their list. */
  outside: (roles, people) => { const all = [roles && (roles === 1 ? "un puesto" : `${said(roles)} puestos`), people && (people === 1 ? "una persona" : `${said(people)} personas`)].filter(Boolean).join(" y "), several = roles + people > 1; return `${all.charAt(0).toUpperCase() + all.slice(1)} ${several ? "tienen" : "tiene"} permisos de${clientText(" clientes")} que no ${several ? "ven" : "ve"}`; },

  // ── One person ──
  sees: { all: (first, n) => `${first} ve ${theClients(n)}`, youAll: (n) => `Ves ${theClients(n)}`, lacks: (first, name) => `${first} no ve ${name}`, youLack: (name) => `No ves ${name}`, many: (first, n) => `${first} no ve ${said(n)}${clientText(" clientes")}`, youMany: (n) => `No ves ${said(n)}${clientText(" clientes")}`,
    /** Whoever sees fewer than they miss: what they do see comes first, and nobody has to count backwards. */
    few: (first, n, name) => `${first} solo ve ${n === 1 ? name : `${said(n)}${clientText(" clientes")}`}`, youFew: (n, name) => `Solo ves ${n === 1 ? name : `${said(n)}${clientText(" clientes")}`}`,
    missing: (n, you) => `${you ? "No ves" : "No ve"} ${agree("los otros", "las otras")} ${said(n)}.`,
    none: (first) => `${first} no ve ${agree("ningún", "ninguna")}${clientText(" cliente")}`, youNone: `No ves ${agree("ningún", "ninguna")}${clientText(" cliente")}`, plane: (first, name) => `${first} sigue en ${name}, en Plane`, noRole: (first) => `${first} es del equipo y no tiene puesto`,
    rest: (n, you, office) => `${you ? "Ves" : "Ve"} ${n === 1 ? agree("el otro", "la otra") : `${agree("los otros", "las otras")} ${said(n)}`}${office ? `, y ${office}` : ""}.`,
    office: (name, you) => `${you ? "Ves" : "Ve"} ${name}.`,
    guest: (first) => `${first} solo ve lo suyo`, guestAbout: "Es de fuera del equipo.", waiting: (first) => `${first} aún no ha entrado`, sent: (when, until) => `Su invitación salió ${when}${until ? ` y caduca ${until}` : ""}.` },
  acts: { role: "Cambiar su puesto", ownRole: "Cambiar tu puesto", giveRole: "Darle un puesto", leaves: "Se va de la empresa", takeGuest: "Quitarle el acceso", team: "Pasar al equipo", again: "Enviarla otra vez", cancel: "Anularla", send: "Enviar la invitación", retry: "Volver a intentar", unlist: "Quitar de la lista", more: (first) => `Más de ${first}` },
  clients: {
    his: agree("Los que ve", "Las que ve"), all: clientText("Sus clientes"), yours: clientText("Tus clientes"), chosen: `${agree("Los", "Las")} eliges tú: ${aNew} no le sale hasta que se ${it} des`, chosenBy: `${agree("Elegidos", "Elegidas")} para esta persona: ${aNew} no le sale hasta que se ${it} den`, byRole: `${agree("Todos", "Todas")}, y cada${clientText(" cliente")} ${agree("nuevo", "nueva")}, por su puesto`, byYours: `${agree("Todos", "Todas")}, y cada${clientText(" cliente")} ${agree("nuevo", "nueva")}, por tu puesto`,
    everyOne: `${agree("Todos", "Todas")}, y cada${clientText(" cliente")} ${agree("nuevo", "nueva")}`, roleSome: `${agree("Los", "Las")} que da su puesto`, change: "Cambiar la lista", empty: `Todavía no hay${clientText(" clientes")}.`, unread: `No se ha podido leer la lista de${clientText(" clientes")}.`, still: (first, n) => (n === "*" ? `${first} ve ${agree("todos", "todas")}.` : n === 0 ? `${first} no ve ${agree("ninguno", "ninguna")}.` : `${first} ve ${n === 1 ? agree("uno", "una") : said(n)}.`), archived: (n) => `Y ${n} ${n === 1 ? agree("archivado", "archivada") : agree("archivados", "archivadas")}`,
    you: (when) => `Se ${it} quitaste ${when}.`, who: (who, when) => `${who} se ${it} quitó ${when}.`, effect: "No le sale en OikSys.", effectAgent: "No le sale en OikSys, ni a su agente.", back: `Devolvérse${it}`, give: `Dárse${it}`, take: `Quitárse${it}`, leave: agree("Dejarlo", "Dejarla"), notNow: "Ahora no",
    planeIn: (when) => `En su proyecto de Plane sigue dentro: mirado ${when}.`, planeUnknown: (when) => `No se ha podido mirar en su proyecto de Plane desde ${when}: puede que siga dentro.`, planeNotYet: "Falta mirar si sigue en su proyecto de Plane.", planeOld: "El enlace lleva al último proyecto que se conoce.", takePlane: `Quitárse${it} en Plane`, gone: (name) => `${name}, en Plane`,
    willLose: (first, name) => `${first} deja de ver ${name} al pulsar`, willSee: (first, name) => `${first} verá ${name} al pulsar`, choose: `Desde ahora ${agree("los", "las")} eliges tú: ${aNew} no le saldrá hasta que se ${it} des.`, plane: "Sigue en su proyecto de Plane", planeYou: `De allí se ${it} quitas tú`, planeLooks: "OikSys mirará si ya está fuera",
    didTake: (first, name) => `${first} ya no ve ${name}`, didGive: (first, name) => `Ahora ${first} ve ${name}`, planeMaybe: "Puede que siga en su proyecto de Plane",
    separate: (who, mine) => mine ? "Ya no seguirás la lista de tu puesto." : `${who} ya no seguirá la lista de su puesto.`,
    onlyOf: (names) => `De ${list(names)} solo verá ${names.length === 1 ? "la ficha" : "las fichas"} y los datos de contacto.`, takeAll: (n) => `Quitar ${theClients(n)}`,
    only: "Solo verá la ficha y los datos de contacto.", pick: (first, name) => `Quitar ${name} a ${first}`, offer: (first, name) => `Dar ${name} a ${first}`,
    // The same words when the page is one's own.
    mine: {
      chosen: `${agree("Los", "Las")} eliges tú: ${aNew} no te sale hasta que te ${it} des`, chosenBy: `${agree("Elegidos", "Elegidas")} para ti: ${aNew} no te sale hasta que te ${it} den`, roleSome: `${agree("Los", "Las")} que da tu puesto`, his: agree("Los que ves", "Las que ves"),
      you: (when) => `Te ${it} quitaste ${when}.`, who: (who, when) => `${who} te ${it} quitó ${when}.`, effect: "No te sale en OikSys.", effectAgent: "No te sale en OikSys, ni a tu agente.", back: `Devolvérte${it}`, give: `Dárte${it}`, take: `Quitárte${it}`,
      willLose: (_, name) => `Dejas de ver ${name} al pulsar`, willSee: (_, name) => `Verás ${name} al pulsar`, choose: `Desde ahora ${agree("los", "las")} eliges tú: ${aNew} no te saldrá hasta que te ${it} des.`,
      didTake: (_, name) => `Ya no ves ${name}`, didGive: (_, name) => `Ahora ves ${name}`, only: "Solo verás la ficha y los datos de contacto.", pick: (_, name) => `Quitarte ${name}`, offer: (_, name) => `Darte ${name}`,
    },
  },
  opens: {
    title: "Lo que puede abrir", yours: "Lo que puedes abrir", later: "Lo que abrirá si vuelve", why: { role: "Por su puesto", more: "Más que su puesto", less: "Menos que su puesto", other: "Distinto de su puesto", own: "Solo suyo" }, whyYours: { role: "Por tu puesto", more: "Más que tu puesto", less: "Menos que tu puesto", other: "Distinto de tu puesto", own: "Solo tuyo" },
    change: "Cambiar", close: "Cerrar", no: "No la abre", noOwn: "No la abres", also: (what) => `Además, ${small(what)}`, not: (what) => `Sin ${small(what)}`, only: (first) => `Solo para ${first}. Su puesto no cambia.`, onlyYou: "Solo para ti. Tu puesto no cambia.", takesRest: (what) => `Si quitas «${what}», se quitan también las demás.`,
    gave: (who, when) => `Se lo dio ${who}, ${when}`, took: (who, when) => `Se lo quitó ${who}, ${when}`, choose: clientText("Elegir clientes"), some: "Solo de", within: clientText("De los clientes que ve"), empty: `No da nada mientras no vea ${agree("ningún", "ninguna")}${clientText(" cliente")}`,
    agent: "Su agente", yourAgent: "Tu agente", reads: (first) => `Lee lo mismo que ${first}, nunca más`, readsYou: "Lee lo mismo que tú, nunca más", noAgent: "Su agente no entra", agentActs: { leer: (first) => `Leer lo mismo que ${first}`, editar: "Proponerle cambios", borrar: "Borrar" }, agentYours: { leer: "Leer lo mismo que tú", editar: "Proponerte cambios", borrar: "Borrar" },
    alsoChanges: "También cambia cosas en las demás aplicaciones, donde esa persona pueda y lo aceptara al conectarlo",
    rest: (n) => `Lo que no abre (${n})`, restYours: (n) => `Lo que no abres (${n})`, idle: "Está guardado, pero no le sirve: no es para su puesto", idleTake: "Quitar",
    there: "Lo abre, y no lo decide OikSys", thereYours: "Lo abres, y no lo decide OikSys", decided: (names) => `${list(names)}: quién entra se decide allí.`,
    last: "Lo último que ha cambiado", lastDown: "No se ha podido leer lo que ha cambiado.", account: "Su cuenta", yourAccount: "Tu cuenta", more: (names, n) => [`${names.join(", ")} y`, `${n} más`],
  },
  // ── The record, about one person ──
  did: {
    other: (who) => `${who} hizo un cambio`, permissions: (who) => `${who} cambió lo que puede hacer`,
    role: (who, role) => `${who} le dio el puesto de ${role}`, type: { team: (who) => `${who} dijo que es del equipo`, client: (who) => `${who} dijo que es de fuera del equipo` }, gave: (who, what) => `${who} le dio ${what}`, took: (who, what) => `${who} le quitó ${what}`, list: (who) => `${who} cambió${clientText(" los clientes que ve").replace(/^ los/, agree(" los", " las"))}`, changed: (who, what) => `${who} cambió ${what}`,
    asRole: (who, what) => `${who} dejó ${what} como en su puesto`, clients: (names) => namedClients(names, n => said(n) + clientText(" clientes"), 2), acts: (verbs, app) => `${list(verbs.map(small))} en ${app}`,
  },

  // ── Whoever has come in and nobody knows ──
  which1: {
    title: (name) => `¿${name} es del equipo?`, came: (when) => `Entró ${when}.`, nothing: "Hasta que lo digas no ve nada.", nothingOther: "Hasta que alguien lo diga no ve nada.", team: "Es del equipo", out: "Es de fuera", outAbout: "Un cliente o un proveedor. Solo ve lo suyo, y nada de esto.",
    with: (role, scope, apps) => `Entra con el puesto de ${role}: ${visibleToRole(scope)} y abre ${apps === 1 ? "una aplicación" : `${said(apps)} aplicaciones`}.`, noRole: "Después hay que darle un puesto: hasta entonces no ve nada.", pick: "Con qué puesto entra", saving: "Guardando…",
  },
});
