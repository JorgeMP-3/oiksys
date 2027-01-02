// OikSys frame v1 · the Spanish text of Administración. The words of every screen (Cerrar, Cancelar, Reintentar…) are in
// es-work.js. A role is a «puesto», what somebody may do is a «permiso», and nobody has to know any other word. The word
// «cliente» is written whole wherever it is meant: a company that calls them something else changes it in one place.
import G from "./es-admin-github.js";
import { agree, catalogue, clientText, phrase } from "./client-words.js";

const plural = (n, one, many) => `${n} ${clientText(n === 1 ? one : many)}`;
const and = new Intl.ListFormat("es");
const list = (names) => and.format(names);
/** Who can: an owner of the portal, with the names of the ones there are. */
const owners = (names) => ["un propietario", ...(names.length ? [new Intl.ListFormat("es", { type: "disjunction" }).format(names)] : [])].join(": ");
const first = (names, max, one = 1) => (names.length > max ? `${names.slice(0, max).join(", ")} y ${names.length - max === 1 ? one : names.length - max} más` : list(names));

export default catalogue({
  title: "Administración", back: "Volver", invite: "Invitar", views: { people: "Personas", programs: "Aplicaciones", agents: "Agentes", roles: "Puestos", record: "Registro", settings: "Ajustes", company: "Empresa" }, list, first,
  unavailable: { programs: "No hay aplicaciones que configurar aquí.", agents: "No hay agentes que administrar aquí." },
  denied: ["Esta página es de quien administra", "Tu cuenta no administra el portal. Si necesitas algo de aquí, pídeselo a quien administra."], down: ["No se ha podido cargar Administración", "Prueba otra vez en unos minutos."],
  missing: (names) => `No ${names.length > 1 || /^(los|las) /.test(names[0]) ? "responden" : "responde"} ${first(names, 4)}. Lo demás está al día.`,
  sources: { access: "el acceso a las páginas", config: "los ajustes", clients: "la lista de clientes", accounts: "el estado de las cuentas", factor: "el segundo factor", invites: "las invitaciones", membership: "quién es del equipo", guests: "las personas de fuera del equipo", whatsapp: "WhatsApp", adopted: "los correos de entrada", departures: "los accesos por cerrar en Plane", tokens: "las claves de acceso", plane: "quién está en Plane" },
  needFactor: "Las invitaciones solo las ve quien ha entrado con segundo factor.", onlyPlane: "Aquí se entra solo con Plane: las altas y las bajas se hacen allí.",
  inPlane: (names) => `En Plane, pero no aquí: ${list(names)}.`, planeUnread: "Plane no responde: no se sabe quién está allí y no aquí.",
  stale: "No se ha podido volver a leer: lo que ves puede haber cambiado.",
  // What only an owner decides: about whoever administers, and about the roles that do. `who` are the owners, by name.
  only: {
    person: (who) => `Administra el portal: su puesto, sus permisos y su acceso solo los cambia ${owners(who)}.`, self: (who) => `Administras el portal: tu puesto y tus permisos solo los cambia ${owners(who)}.`, role: (who) => `Este puesto administra el portal: lo que da solo lo cambia ${owners(who)}.`,
    setting: (who) => `Esto solo lo cambia ${owners(who)}.`, roles: (roles, who) => `${list(roles)}: ${roles.length > 1 ? "son puestos que administran, y solo los da" : "es un puesto que administra, y solo lo da"} ${owners(who)}.`, unread: "No se ha podido leer qué puestos administran el portal. Hasta entonces, aquí no se cambia nada.",
  },
  filter: "Buscar a alguien", noMatch: "Nadie se llama así.", unnamed: "Sin nombre", nobody: ["Todavía no hay nadie", "Invita a la primera persona."], choose: { people: ["No encontramos a esa persona", "Puede haberse anulado su invitación."], roles: ["Ese puesto no existe", "Elige otro de la lista."], settings: ["Ese ajuste no está en esta empresa", "Elige otro de la lista."] },
  groups: { asks: "Pendiente de ti", team: "Equipo", invited: "Aún no han entrado", guests: "De fuera del equipo", agents: "Agentes", out: "Sin acceso" },
  cols: { name: "Persona", role: "Puesto", sees: "Ve", apart: "Aparte de su puesto", status: "Acceso" },
  kinds: { team: "Del equipo", guest: "De fuera del equipo", unknown: "Sin clasificar", agent: "Agente", paused: "En pausa", role: "Puesto", owner: "Del equipo, propietario del portal", setting: "Ajuste" },
  noRole: "Sin puesto", sees: (names) => first(names, 4), nothing: "Nada todavía", apart: { more: (names) => `además, ${names}`, less: (names) => `sin ${names}` },
  status: { in: "Entra", waiting: "Sin entrar todavía", invited: "Invitación enviada", prepared: "Sin invitar todavía", failed: "Invitación sin enviar", out: "Sin acceso", plane: "Entra con Plane", none: "Sin cuenta", unknown: "Sin dato" },
  asks: { failed: "Repite la invitación", unknown: "Di si es del equipo o de fuera", departure: "Falta cerrar su acceso en Plane", role: "Dale un puesto", invalid: "Tiene un permiso que no se entiende" },
  you: "Tú",
  facts: { role: "Puesto", status: "Acceso", mail: "Correo", factor: "Segundo factor", plane: "Plane", whatsapp: "WhatsApp", people: "Personas", admins: "Administra" },
  statusAbout: {
    in: "Entra con su cuenta de OikSys", waiting: "Tiene su cuenta de OikSys, pero no ha entrado nunca con ella", plane: "Entra con su cuenta de Plane", none: "No tiene cuenta para entrar", out: "Se le quitó: no puede entrar", unknown: "No se sabe: el servicio de cuentas no responde", unsure: "No se sabe si ha entrado: faltan las invitaciones",
    sent: (day, until) => `Invitación enviada ${day}${until ? `. Caduca ${until}` : ""}`, prepared: "Dado de alta, sin invitar todavía", pending: "La invitación está saliendo", resend_pending: "Se está reenviando la invitación", cancel_pending: "Se está anulando la invitación",
    failed: "La invitación no ha salido: el servicio de cuentas no respondió", rejected: "El servicio de cuentas no ha aceptado ese correo",
  },
  proposed: (role) => `Ha pedido ser ${role}`, factor: { on: "Obligatorio para esta persona", role: "Obligatorio por su puesto", off: "Opcional" },
  planeRole: { admin: "Administra el espacio", member: "Miembro", guest: "Cuenta de invitado", unknown: "Sin dato" }, planeOff: "Cuenta desactivada", planeNone: "No está en Plane", planeDown: "Plane no responde", planeApart: { none: "No está en Plane", off: "Desactivada en Plane" },
  whatsapp: { unverified: (n) => `Termina en ${n}. Falta confirmarlo`, verified: (n) => `Termina en ${n}. Falta que lo acepte desde su perfil`, opted_in: (n) => `Termina en ${n}` },
  adopted: { ready: "Su cuenta de Plane ya está unida", pending: "Se está reenviando su correo de entrada", sent: "Correo de entrada reenviado", rejected: "No se ha podido reenviar su correo de entrada" },
  departures: {
    preparada: "Falta pedir a Plane que le quite el acceso.", enviando: "Se está comprobando en Plane.", desconocida: "No se sabe si Plane le ha quitado el acceso.", no_aplicada: "Ya no entra en OikSys. En Plane, todavía sí.", rechazada: "Ya no entra en OikSys. En Plane, todavía sí.",
    verificar_bff: "Plane ya ha contestado: falta comprobar cómo ha quedado.", reactivada: "Ha vuelto a OikSys. Si le quitaste el acceso a Plane, devuélveselo allí.",
    moved: "Su cuenta cambió mientras se le quitaba el acceso. Revisa la anterior en Plane y recupérala a mano.", clash: "Plane no acepta la petición: la tiene que revisar quien lleva el servidor.",
  },
  recover: "Recuperar en Plane",

  // ── What the person may see, and why ──
  permits: {
    title: "Lo que puede ver", none: "Todavía nada. Dale un puesto o un permiso.", noneRole: "Este puesto no da ninguna aplicación.", noneAgent: "Este agente no puede consultar nada.",
    given: (n) => (n === 1 ? "Un permiso solo suyo" : "Permisos solo suyos"), role: (role) => `Por su puesto, ${role}`, taken: "Su puesto lo da, pero se le ha quitado",
    idle: (role) => (role ? `Guardado, pero no le sirve: no es para su puesto, ${role}` : "Guardado, pero no le sirve mientras no tenga un puesto"), idleRole: "Guardado, pero no sirve: no es para este puesto", takeIdle: "Hoy no le da nada: esa aplicación no es para su puesto.", takeIdleRole: "Hoy no da nada: esa aplicación no es para este puesto.", pages: "Páginas de OikSys", noPages: "Ninguna",
    all: "de todos los clientes", some: (names) => `de ${first(names, 3, agree("uno", "una"))}`, count: (n) => `de ${plural(n, "cliente", "clientes")}`, yes: "", named: { known: (name) => name, archived: (name) => `${name}, ${clientText("cliente archivado")}`, other: (id) => `${clientText("cliente")} ${id}`, unread: (id) => `${clientText("cliente")} ${id}` }, registry: "No se ha podido leer la lista de clientes: ahora no se puede elegir.", noClients: "Todavía no hay clientes: se crean en su página.", instead: (what) => `Su puesto da ${what}`, invalid: "No se entiende lo que hay guardado, y mientras tanto no da nada. Cámbialo o quítalo.", gone: { unpublished: "La herramienta no está publicada", retired: "La herramienta se ha retirado", orphan: "La herramienta ya no existe" },
    actions: { leer: "Ver", editar: "Editar", borrar: "Borrar", usar: "Usar", contexto: "Dar contexto", crear: "Crear", administrar: "Administrar" },
    giveBack: (thing, name) => `¿Devolver ${thing} a ${name}?`, gives: (role, what) => `Volverá a tener lo que da su puesto, ${role}: ${what}.`, give: "Dar un permiso", change: "Cambiar", take: "Quitar", back: "Devolver", save: "Guardar", start: "Con lo que empieza todo el equipo",
    giveTo: (name) => `Dar un permiso a ${name}`, changeFor: (thing, name) => `${thing}, para ${name}`, thing: "Qué", pickThing: "Elige una aplicación", notFor: (names) => `Las que no son para su puesto no salen: ${first(names, 4)}. Eso se decide al instalar cada una.`, noRoleYet: (names) => `Para estas necesita antes un puesto: ${first(names, 4)}.`, notForRole: (names) => `Las que no son para este puesto no salen: ${first(names, 4)}. Eso se decide al instalar cada una.`, apps: "Aplicaciones", tools: "Herramientas del equipo", what: "Qué puede hacer",
    scope: "Qué clientes", scopes: { some: "Solo estos clientes", all: "Todos los clientes, y cada cliente nuevo", none: "Ningún cliente" }, had: "ya lo tiene", already: (what) => (what ? `Ya lo tiene, ${what}.` : "Ya lo tiene."), roleGives: (role, what) => `Por su puesto, ${role}, ya lo tiene${what ? ` ${what}` : ""}. Lo que elijas aquí vale solo para esta persona.`, roleNot: (role) => `Su puesto, ${role}, no lo da. Lo que elijas aquí vale solo para esta persona.`,
    affects: (names) => (names.length ? `Cambia para ${first(names, 4)}.` : "Nadie tiene hoy este puesto."), nothing: "nada",
  },
  // The list «Clientes» is the limit of the others. `label` is its name, and `names`, the clients that it does not have.
  limit: {
    each: "Cada persona, solo con los clientes de su lista.",
    all: (label, n) => (n === 1 ? phrase`solo del cliente de «${label}»` : phrase`solo de ${agree("los", "las")} ${n} clientes de «${label}»`), empty: (label) => phrase`No da ningún cliente: la lista «${label}» está vacía.`, outside: (label, names) => `Aquí no vale para ${first(names, 3)}: no ${names.length === 1 ? "está" : "están"} en «${label}».`,
    later: clientText(agree("Los clientes que se creen después y los archivados que se recuperen no entran solos: hay que marcarlos.", "Los clientes que se creen después y las archivadas que se recuperen no entran solas: hay que marcarlas.")),
    own: (names) => `No cambia para ${list(names)}: ${names.length === 1 ? "tiene su propia lista y se queda como está. Si también es para esa persona, cambia la suya" : "tienen su propia lista y se quedan como están. Si también es para esas personas, cambia la de cada una"}.`,
    given: (label) => phrase`Tienen en una aplicación algún cliente que no está en su lista «${label}», y ahí ` + agree("no lo ven. Si se les quitó a propósito, está bien así. Si deben verlo, márcalo en su lista.", "no la ven. Si se les quitó a propósito, está bien así. Si deben verla, márcala en su lista."),
    none: clientText("Y ninguna otra aplicación dará clientes."), every: clientText("todos los clientes"),
    where: (clients, apps) => `${first(clients, 2)}, en ${first(apps, 2)}`,
  },
  // Of `mcp`, where there is something else that an agent may write in, `opens`.
  notes: { mcp: "Lo que puede hacer el agente de cada persona, además de lo que dé cada aplicación. Sin esto, su agente no hace nada. Con «Editar» puede preparar preguntas a otras áreas, que solo envía su persona, y respuestas, que siempre aprueba alguien.", opens: "«Editar» también le deja cambiar cosas en las demás aplicaciones, donde su persona pueda y lo aceptara al conectarlo.",
    clientes: clientText("El límite de las demás aplicaciones: ninguna da un cliente que no esté aquí. Los agentes de la empresa van aparte."), clientesPlane: clientText("El límite de las demás aplicaciones: ninguna da un cliente que no esté aquí. Sus proyectos de Plane y los agentes de la empresa van aparte.") },
  levels: { full: "Todo", partial: "Una parte", none: "Nada" },
  roles: { people: (n) => (n ? plural(n, "persona", "personas") : "Nadie"), admins: "Administra", adminsYes: "Sí: invita, da permisos y cambia los ajustes", adminsNo: "No", pages: "Páginas de OikSys", apps: "Aplicaciones y herramientas", fixed: "Lo decide cada aplicación", level: (section, role) => `${section}, para ${role}`, levelLegend: "Qué ve de esta página" },

  // ── Questions and forms. Each one says to whom and what ──
  forms: {
    invite: { title: "Invitar a alguien", text: "Le llega un correo para crear su cuenta.", yes: "Enviar invitación", name: "Nombre", email: "Correo", role: "Puesto", pick: "Elige un puesto", guest: "De fuera del equipo. Solo ve lo suyo.",
      prepare: "Permitir que su agente prepare cambios", readOnly: "Si no marcas la casilla, solo lee. La persona decide si aprueba cada cambio.", approve: "La persona tendrá que aprobar lo que prepare su agente.",
      inherited: "Con este puesto, su agente ya puede preparar cambios para que la persona los apruebe.", closed: "Con este puesto no puede conectar un agente.",
      office: "Dar acceso a La oficina", about: "Podrá leer lo que el equipo ha escrito sobre cómo trabajamos.", reads: (what, of) => `Leerá ${what} ${of}.`, ownList: "Se quedará con una lista propia, sin La oficina. No verá automáticamente a quien se añada después." },
    denied: "sin acceso",
    opens: (sees, pages, invitation) => (sees.length || pages.length ? `${invitation ? "Con esta invitación" : "Con este puesto"} ve ${list([...new Set([...pages, ...sees])])}.` : "Este puesto todavía no da nada."),
    role: { title: (name) => `Puesto de ${name}`, text: "Verá lo que dé su nuevo puesto. Sus permisos propios se quedan como están.", yes: "Cambiar puesto", proposed: "es el que ha pedido" },
    take: { title: (thing, name) => `¿Quitar ${thing} a ${name}?`, own: (verbs, thing, which) => `Dejará de poder ${verbs} ${thing}${which ? `, ${which}` : ""}.`, role: (role, what) => `Se quedará con lo que da su puesto, ${role}: ${what}.`, of: (names) => (names.length ? `Dejan de tenerlo ${first(names, 4)}.` : "Hoy nadie tiene este puesto."), yes: "Quitar" },
    off: { title: (name) => `¿Quitar el acceso a ${name}?`, text: "Se cierran sus sesiones y no podrá volver a entrar. Sus permisos se guardan por si vuelve.", plane: " El acceso a Plane se quita por separado.", yes: "Quitar el acceso" },
    on: { title: (name) => `¿Devolver el acceso a ${name}?`, text: "Podrá volver a entrar con su cuenta, con el puesto y los permisos que tenía. Quien haya recibido sus clientes conserva el acceso.", plane: " Si le quitaste el acceso a Plane, devuélveselo allí.", yes: "Devolver el acceso" },
    cancelInvite: { title: (name) => `¿Anular la invitación de ${name}?`, text: "El enlace que recibió deja de servir y desaparece de la lista. Para que entre habrá que enviar otra.", yes: "Anular invitación" },
    unlist: { title: (name) => `¿Quitar a ${name}?`, text: "Nadie le ha escrito todavía. Desaparece de la lista, y se le puede volver a dar de alta.", yes: "Quitar" },
    send: { title: (name) => `¿Enviar la invitación a ${name}?`, text: (mail) => `Le llega a ${mail}. El enlace caduca en 24 horas.`, yes: "Enviar" },
    resend: { title: (name) => `¿Reenviar la invitación a ${name}?`, text: (mail) => `Llega otra vez a ${mail}. El enlace anterior deja de servir.`, yes: "Reenviar" },
    retry: { title: (name) => `¿Volver a intentar la invitación de ${name}?`, text: (mail) => `Se envía a ${mail}.`, yes: "Volver a intentar" },
    factor: { title: (name, on) => (on ? `¿Exigir segundo factor a ${name}?` : `¿Quitar la exigencia de segundo factor a ${name}?`), text: (on) => (on ? "La próxima vez que entre tendrá que poner también un código o usar su llave." : "Se le pedirá solo si lo exige su puesto."), yes: (on) => (on ? "Exigir" : "Quitar exigencia") },
    type: { title: (name) => `¿De dónde es ${name}?`, text: "Quien es del equipo puede tener un puesto. Quien es de fuera solo ve lo suyo.", yes: "Guardar", team: "Del equipo", client: "De fuera del equipo",
      back: role => role ? `Al guardar recuperará el puesto de ${role} y sus accesos personales.` : "Si tenía accesos personales, los recuperará al guardar." },
    link: { title: (name) => `Unir una cuenta de OikSys a ${name}`, text: (name) => `Quien entre con esa cuenta entrará como ${name}. Es el identificador de su usuario en el servicio de cuentas, no su correo.`, yes: "Unir cuenta", subject: "Identificador de la cuenta" },
    unlink: { title: (name) => `¿Separar la cuenta de OikSys de ${name}?`, text: "No podrá entrar con ella y se cierran las sesiones abiertas. Su cuenta de Plane no cambia. Se puede volver a unir.", yes: "Separar cuenta" },
    whatsapp: { title: (name) => `Vincular el WhatsApp de ${name}`, text: "Con el número que te haya dado. Después lo acepta esa persona desde su perfil.", yes: "Vincular", number: "Número con prefijo" },
    whatsappOk: { title: (name) => `¿Confirmar el WhatsApp de ${name}?`, text: "Hazlo cuando WhatsApp haya aceptado el número. Después falta que lo acepte desde su perfil.", yes: "Confirmar" },
    whatsappOff: { title: (name) => `¿Quitar el WhatsApp de ${name}?`, text: "Deja de poder hablar con su agente por WhatsApp.", yes: "Quitar" },
    adopted: { title: (name) => `¿Reenviar el correo de entrada a ${name}?`, text: "Le llega otra vez el correo para entrar. El enlace anterior deja de servir.", yes: "Reenviar" },
    departure: { title: (name) => `¿Comprobar en Plane el acceso de ${name}?`, text: "Se vuelve a preguntar a Plane y, si hace falta, se le pide otra vez.", yes: "Comprobar" },
    token: { title: (prefix, name) => `¿Retirar la clave ${prefix} de ${name}?`, text: "Lo que la esté usando deja de funcionar en el momento. No se puede recuperar: habría que crear otra.", yes: "Retirar" },
    adopt: { title: (n, back) => (back ? `¿Deshacer la unión de ${plural(n, "cuenta", "cuentas")}?` : `¿Unir ${plural(n, "cuenta", "cuentas")}?`), text: (names, back) => `${names}. ${back ? "Se separan sus cuentas y se quedan sin acceso a OikSys. Solo se deshace lo que hizo este mismo plan." : "Desde ahora se entra con la cuenta de OikSys. Se hace de una en una y se para en la primera que falle."}`, yes: (back) => (back ? "Deshacer" : "Unir") },
    disconnect: { title: (program, name) => `¿Desconectar ${program}, de ${name}?`, text: "Deja de entrar en ese momento. Su persona puede volver a conectarlo mientras tenga el permiso «Agentes».", yes: "Desconectar" },
    githubOff: G.ask,
  },
  menu: { role: "Cambiar puesto", factorOn: "Exigir segundo factor", factorOff: "Quitar la exigencia de segundo factor", type: "Cambiar si es del equipo o de fuera", link: "Unir una cuenta de OikSys", unlink: "Separar su cuenta de OikSys", whatsapp: "Vincular su WhatsApp", whatsappOk: "Confirmar su WhatsApp", whatsappOff: "Quitar su WhatsApp", adopted: "Reenviar su correo de entrada", send: "Enviar la invitación", resend: "Reenviar invitación", retry: "Volver a intentar", cancelInvite: "Anular invitación", unlist: "Quitar de la lista", off: "Quitar el acceso", on: "Devolver el acceso", type2: "Decir de dónde es" },
  need: { name: "Escribe su nombre.", email: "Escribe su correo entero, con la arroba.", role: "Elige un puesto.", thing: "Elige qué permiso.", action: "Marca al menos una cosa.", clients: "Marca al menos un cliente.", same: "Es lo que ya tiene.", type: "Elige una de las dos.", subject: "No es un identificador: son 32 letras y números en cinco grupos separados por guiones.", number: "Escribe el número entero, con el signo + y el prefijo del país.", registry: "No se ha podido leer la lista de clientes. Cierra y prueba otra vez." },
  problems: {
    agentScope: "Para dar al agente acceso a clientes que no puedes ver en esta aplicación, pídeselo a un propietario.",
    changed: "Alguien lo ha cambiado antes. Esto es lo que hay ahora: revísalo y vuelve a guardar.", own: "No se ha guardado: eso solo lo cambia un propietario.", secondFactor: "Para esto tienes que haber entrado con segundo factor.", taken: "Ese correo ya tiene cuenta o una invitación. Mira en Personas.", login: "El servicio de cuentas no responde. No se ha guardado: prueba otra vez en unos minutos.",
    linked: "Esa cuenta o esa persona ya están unidas a otra. No se ha cambiado nada.", departure: "Plane no ha contestado. No se ha cambiado nada: prueba otra vez.", already: "Ya estaba así: alguien lo ha hecho antes.", invalid: "El servidor no lo ha aceptado. Revisa lo que has puesto.", identity: "Esa cuenta no existe en el servicio de cuentas. No se ha cambiado nada: revisa el identificador.", notAdopted: "No la unió este plan, o ha cambiado después. No se ha tocado.", checked: "Comprobado: esto es lo que hay ahora. Si no está hecho, guárdalo otra vez.", notDone: "Comprobado: no se ha guardado. Puedes hacerlo otra vez.",
    denied: "No se ha guardado: tu cuenta no puede cambiar esto. Lo de quien administra solo lo cambia un propietario.", tooMany: (max) => phrase`No se ha guardado: en una lista caben hasta ${max} clientes. Elige «Todos los clientes» o acorta la lista.`, tooBig: "No se ha guardado: es demasiado de una vez. Hazlo por partes.",
    undoMoved: "Ya no está como lo dejaste, así que no se ha tocado. Esto es lo que hay ahora.", undoUnread: "No se ha podido leer cómo está ahora, así que no se ha deshecho.", undoUnknown: "No ha llegado la respuesta. Lo que ves es lo que hay ahora.",
  },
  enterAgain: "Entrar otra vez", check: "Comprobar",
  did: {
    invite: (f) => ["Invitación enviada", f.name], send: (f) => ["Invitación enviada", f.person.name], resend: (f) => ["Invitación reenviada", f.person.name], retry: (f) => ["Invitación enviada", f.person.name], cancelInvite: (f) => [f.person.invite?.state === "prepared" ? "Fuera de la lista" : "Invitación anulada", f.person.name], role: (f, name) => ["Puesto cambiado", `${f.person.name}: ${name(f.role)}`], permit: (f, name, thing) => [f.taking ? "Permiso quitado" : f.giving ? "Permiso devuelto" : f.give ? "Permiso dado" : "Permiso cambiado", `${thing}, ${f.target.name}`],
    level: (f, name) => ["Página cambiada", `${f.label}, ${name(f.role)}`],
    config: ({ values = {} }) => Object.keys(values).length === 1 && typeof values["personas.incluir_clientes"] === "boolean"
      ? [values["personas.incluir_clientes"] ? "Desde ahora salen en las listas de las aplicaciones." : "Ya no salen en las listas de las aplicaciones.", ""]
      : ["Ajuste guardado", ""],
    factor: (f) => [f.required ? "Segundo factor exigido" : "Segundo factor según su puesto", f.person.name], type: (f) => ["Guardado", f.person.name], off: (f) => ["Acceso quitado", f.person.name], on: (f) => ["Acceso devuelto", f.person.name], departure: (f) => ["Comprobado con Plane", f.person.name], link: (f) => ["Cuenta unida", f.person.name], unlink: (f) => ["Cuenta separada", f.person.name],
    whatsapp: (f) => ["WhatsApp vinculado", f.person.name], whatsappOk: (f) => ["WhatsApp confirmado", f.person.name], whatsappOff: (f) => ["WhatsApp quitado", f.person.name], adopted: (f) => ["Reenvío pedido", f.person.name], token: (f) => ["Clave retirada", f.name], githubOff: (f) => [G.did, f.organisation], disconnect: (f) => ["Agente desconectado", `${f.agent.program}, de ${f.name}`],
  },
  // How it has ended, when it is not only «done». The states that stay open are said with the words of `departures`.
  didNote: { departure: "Ya no puede entrar en OikSys. Falta que Plane lo confirme.", already: "Ya era su cuenta: no ha cambiado nada", hecha: "Ya no entra en OikSys ni en Plane", resuelta: "En Plane ya está resuelto", cancelada: "No se ha pedido a Plane: la persona o su cuenta han cambiado" },

  // ── Settings ──
  // The name of each one, what it is for and, where its row has no value to say, the same in fewer words.
  programsOff: names => names.length ? "Sin acceso a " + list(names) : "Todos activados",
  agentProgram: name => name + " para los agentes",
  settings: {
    programs: ["Programas para agentes", "Si desmarcas un programa, ningún agente podrá usarlo. Las personas mantienen el acceso. Las propuestas esperan hasta que caduquen."],
    admins: ["Quién administra", "Los puestos que invitan, dan permisos y cambian estos ajustes. Los propietarios administran siempre."], factor: ["Segundo factor", "Los puestos que tienen que entrar con un código o una llave, además de la contraseña. A quien administra se le pide siempre."],
    guests: ["Personas de fuera del equipo", "Lo que pueden hacer las personas invitadas de fuera del equipo."], guestsPlane: "Con Plane, el cambio vale cuando Plane dice quién es cada persona.", entry: ["Página de entrada", "Qué botones ve quien va a entrar."], jev: ["Análisis de anuncios", "Qué se mira cada mañana y cada tarde, y cuánto lleva gastado."],
    tokens: ["Claves de acceso", "Las que crea cada persona en Mi perfil para sus programas. Duran unas horas y puedes retirarlas.", "Las de los programas de cada persona"], github: ["GitHub", "De la organización que conectes aquí llegan las herramientas que hace el equipo.", "De dónde llegan las herramientas del equipo"], teamTools: ["Herramientas del equipo", "No llega ninguna nueva y no se puede publicar ninguna. No se ha borrado nada."], connected: ["Agentes conectados", "Los programas, como Claude Code o Codex, que cada persona ha conectado para que trabajen por ella. Ninguno puede hacer más de lo que puede su persona.", "Los de cada persona: qué pueden hacer y cómo se desconectan"], agents: ["Agentes", "Crear, pausar y configurar los agentes de la empresa."], adoption: ["Unir cuentas de Plane", "Para la mudanza: une de una vez las cuentas de Plane con las de OikSys, con el plan que prepara quien la hace.", "De una vez, para la mudanza"],
  },
  settingNames: { "herramientas.github": ["GitHub", ""], "administran.roles": ["Quién administra", ""], "mfa.roles": ["Segundo factor", ""], "clientes.pueden_entrar": ["Pueden entrar", "Si lo quitas, su cuenta sigue ahí y ven que su acceso no está activo."], "personas.incluir_clientes": ["Salen en las aplicaciones", "En sus listas de personas, y solo para quien administra"], "entrada.un_boton": ["Un solo botón, «Entrar»", "Con la cuenta de OikSys. Entrar con Plane queda solo para una emergencia."], "jev.imagenes": ["Las imágenes de los anuncios", "Además de sus cifras."], "jev.fotogramas": ["Los fotogramas de los vídeos", "Necesita las imágenes y tiene su propio tope de gasto."] },
  settingNow: { guests: ["No pueden entrar", "Pueden entrar"], entry: ["Con dos botones, «Entrar» y «Entrar con Plane»", "Con un solo botón, «Entrar»"], jev: ["Mira las cifras de los anuncios", "Mira las cifras y las imágenes de los anuncios", "Mira las cifras, las imágenes y los fotogramas de los vídeos"] },
  yes: "Sí", no: "No", noneRoles: "Solo quien administra", save: "Guardar",
  jev: { rows: { mensual: "Todo el mes", visual_mensual: "Imágenes, este mes", visual_diario: "Imágenes, hoy", fotogramas: "Fotogramas, en total" }, spent: "Gastado", cols: ["Presupuesto", "Gastado", "Tope", "Queda"], over: "agotado", near: "casi agotado", none0: "sin presupuesto", most: (sum) => `como mucho, ${sum}`, ceiling: "Los topes se fijan en el servidor. Desde aquí no se suben.", none: "Todavía no ha llegado ningún análisis.", stale: (when) => `El último análisis es de ${when}: hace demasiado para enseñar sus cifras.`, down: "No se ha podido leer el gasto.", at: (when) => `Análisis de ${when}.`,
    result: { failed: (n, of) => `El último análisis falló en ${n} de ${plural(of, "cliente", "clientes")}.`, over: (n, of) => `El último análisis se quedó sin presupuesto en ${n} de ${plural(of, "cliente", "clientes")}.`, origin: { ultimo_bueno: "El último análisis no pudo leer estos ajustes y usó los anteriores.", config_json: "El último análisis no pudo leer estos ajustes y usó los del servidor." }, other: "El último análisis se hizo con otros ajustes. Los de aquí valen desde el próximo." } },
  tokens: { none: "Nadie ha creado ninguna.", until: (when) => `Caduca ${when}`, past: "Caducada", gone: "Retirada", take: "Retirar", used: "Qué se ha hecho con ellas", more: "Ver más", down: "No se han podido leer.", acts: { create: "creó la clave", revoke: "retiró la clave", use: "usó la clave" }, refused: "rechazada", nothing: "Todavía nada." },
  // Turned off on the server, with an order. `left`: an application of GitHub that goes on being able to read there.
  teamTools: {
    now: { kept: "Apagadas. Las publicadas siguen abiertas", closed: "Apagadas. Las publicadas están cerradas" },
    pages: { kept: "Las que ya estaban publicadas las abren las mismas personas que antes.", closed: "Las que ya estaban publicadas no las abre nadie." },
    left: (name) => `GitHub no sabe que están apagadas: la aplicación «${name}» todavía puede leer allí. Si no las vais a encender más, la borra un propietario de la organización de GitHub.`,
    unread: "No se ha podido leer qué aplicación de GitHub queda puesta.",
    on: "Quien lleva el servidor las enciende otra vez con la orden «oiksys tools», y vuelve todo lo que había. Con «oiksys status» ve qué queda en GitHub.",
  },
  connected: {
    none: "Ahora no hay ningún agente conectado.", down: "Ahora no se puede saber qué agentes hay conectados: el servicio que los guarda no responde.", count: (agents, people) => `${agents === 1 ? "1 agente conectado" : `${agents} agentes conectados`}, de ${people === 1 ? "1 persona" : `${people} personas`}.`,
    end: "Desconectar", endOf: (program, name) => `Desconectar ${program}, de ${name}`, again: "Quien lo tenía puede volver a conectarlo. Para que no pueda, quítale el permiso «Agentes».", you: (name) => `${name} (tú)`,
    since: (when) => `Conectado ${when}`, last: (when) => `Entró por última vez ${when}`, never: "Todavía no ha entrado", device: "Nombre sin comprobar", elsewhere: (host) => `Nombre sin comprobar. Está en ${host}`, backed: (host) => (host ? `Comprobado. Está en ${host}` : "Su sitio está comprobado"),
    past: "Desconectados en los últimos 30 días", ended: (when, why) => [why, when].filter(Boolean).join(", "), why: { person: "Lo desconectó su persona", administrator: "Lo desconectó quien administra", access: "Cambió el acceso de su persona o se recuperó una copia de seguridad", program: "Se desconectó el propio programa", expired: "90 días sin entrar" },
    apps: { plane: "Plane", anuncios: "Anuncios", crm: "CRM", tableros: "Tableros", context: "lo que sabemos" },
    may({ top, alone, reads, writes, context, erases }) {
      const names = (ids) => list(ids.map((id) => this.apps[id] ?? id));
      if (top < 1) return "No puede hacer nada";
      if (alone) return top === 2 ? (erases ? "Lee, cambia y borra" : "Lee y cambia") : "Solo lee";
      return [[...reads, ...(context === 1 ? ["context"] : [])], writes].map((ids, i) => (ids.length ? `${i ? (erases ? "lee, cambia y borra en" : "lee y cambia") : "lee"} ${names(ids)}` : "")).concat(context === 2 ? "lee lo que sabemos y prepara preguntas y respuestas" : "").filter(Boolean).join("; ").replace(/^./, (letter) => letter.toUpperCase());
    },
  },
  adoption: { plan: "Plan", review: "Revisar", bad: "Ese plan no vale: no se hará nada.", people: (n) => plural(n, "persona en el plan", "personas en el plan"), join: "Unir", back: "Deshacer", done: "Unida", again: "Ya estaba unida", undone: "Separada y sin acceso", failed: "No se ha hecho", lost: "No se sabe si se ha hecho: comprueba a esta persona antes de repetir", stopped: "Se ha parado aquí. Las siguientes no se han tocado." },
  guests: { down: "No se ha podido leer quiénes son.", none: "Todavía no ha entrado nadie de fuera del equipo.", who: "Quiénes son" },

  // ── Log ──
  record: {
    // What the agents of the people have done is apart from what people change, and its words are in es-agent-record.js.
    which: "Qué se ve del registro",
    filters: { all: "Todo", people: "Personas", clients: "Clientes", agents: "Agentes" },
    search: "Busca en el registro", hint: "Hugo, archivado, Citas…", narrow: "Una persona, un cliente", noMatch: "Nada de eso.",
    intro: "Aquí queda quién cambió qué, y no se puede borrar.", byAgent: "Qué ha hecho cada agente",
    latest: (day, hour) => `Lo último, ${day} a las ${hour}`,
    handover: (who, name, from, clients, app, action) => `${who ? `${who} dio` : "Diste"} a ${name} ${app ? `«${action}» en ${app} para ${clients}` : clients} por la salida de ${from}`,
    gave: (who, name, client) => `${who ? `${who} dio` : "Diste"} ${client} a ${name}`,
    took: (who, name, client) => `${who ? `${who} quitó` : "Quitaste"} ${client} a ${name}`,
    changed: (who, what) => `${who ? `${who} cambió` : "Cambiaste"} ${what}`,
    what: (app, action, whose) => `lo que ${whose} puede ${action} en ${app}`,
    permission: (app, action, whose) => `el permiso ${action} en ${app} para ${whose}`,
    section: (section, role) => `la página ${section} para ${role}`,
    values: (before, after) => `Antes, ${before}. Ahora, ${after}`,
    install: "La instalación del portal", update: "La actualización del portal", host: "Quien lleva el servidor", system: "El servidor", someone: "Alguien",
    none: ["Todavía no hay nada", "Aquí queda quién cambia qué, y no se puede borrar."], down: "No se ha podido leer el registro.", more: "Ver más antiguas",
    nothing: "nada", noRoles: "ningún puesto", asRole: "lo de su puesto",
    agents: {
      agent_ended: (who, program, name) => `${who ? `${who} desconectó` : "Desconectaste"} ${program}, el agente de ${name}`,
      agent_end_requested: (who, program, name) => `${who ? `${who} pidió` : "Pediste"} desconectar ${program}, el agente de ${name}, y no hubo respuesta`,
    },
    applications: {
      link_added: (who, name) => `${who ? `${who} añadió` : "Añadiste"} ${name ?? "un enlace"} a las aplicaciones del equipo`,
      link_removed: (who, name) => `${who ? `${who} quitó` : "Quitaste"} ${name ?? "un enlace"} de las aplicaciones del equipo`,
      application_saved: (who) => `${who ? `${who} guardó` : "Guardaste"} los datos de una aplicación`,
    },
    github: {
      connect_requested: (who, name) => `${who ? `${who} pidió` : "Pediste"} conectar GitHub con ${name}, y no consta que terminara`,
      disconnect_requested: (who, name) => `${who ? `${who} pidió` : "Pediste"} desconectar ${name} de GitHub, y no consta que terminara`,
    },
    role: (whom) => `el puesto de ${whom}`, firstRole: (who, whom, after) => `${who ? `${who} dio` : "Diste"} a ${whom} el puesto ${after}`,
    roleOf: (role) => `el puesto ${role}`, agentOf: (name) => `el agente ${name}`,
    type: (who, whom, after) => `${who ? `${who} dijo` : "Dijiste"} que ${whom} es ${after}`, types: { team: "del equipo", client: "de fuera del equipo" },
    list: (who, clients, people) => `${who ? `${who} cargó` : "Cargaste"} una lista: ${plural(clients, "cliente nuevo", "clientes nuevos")} y ${plural(people, "persona nueva", "personas nuevas")}`,
    said: (who, [other, own], name) => `${who ? `${who} ${other}` : own} ${name}`, renamed: (what, after) => `${what} a ${after}`,
    deleted: (who) => who ? `${who} borró un problema que contó` : "Borraste un problema que contaste",
    clientVerbs: {
      client_created: ["creó el cliente", "Creaste el cliente"],
      client_renamed: ["cambió el nombre del cliente", "Cambiaste el nombre del cliente"],
      client_archived: ["archivó el cliente", "Archivaste el cliente"],
      client_restored: ["recuperó el cliente", "Recuperaste el cliente"],
      plane_linked: ["unió a Plane el cliente", "Uniste a Plane el cliente"],
      plane_unlinked: ["separó de Plane el cliente", "Separaste de Plane el cliente"],
    },
    verbs: {
      user_disabled: ["quitó el acceso a", "Quitaste el acceso a"],
      user_active: ["devolvió el acceso a", "Devolviste el acceso a"],
      identity_linked: ["unió la cuenta de", "Uniste la cuenta de"],
      identity_unlinked: ["separó la cuenta de", "Separaste la cuenta de"],
      user_created: ["creó la cuenta de", "Creaste la cuenta de"],
      user_created_from_plane: ["creó desde Plane la cuenta de", "Creaste desde Plane la cuenta de"],
      user_adopted: ["unió con Plane la cuenta de", "Uniste con Plane la cuenta de"],
      plane_linked: ["unió con Plane a", "Uniste con Plane a"],
      prepared: ["dio de alta, sin invitar todavía, a", "Diste de alta, sin invitar todavía, a"],
      created: ["invitó a", "Invitaste a"],
      enrollment_factor_optional_by_role: ["no exigió segundo factor al invitar, por su puesto, a", "No exigiste segundo factor al invitar, por su puesto, a"],
      sent: ["envió la invitación a", "Enviaste la invitación a"],
      resend_requested: ["pidió reenviar la invitación de", "Pediste reenviar la invitación de"],
      resent: ["reenvió la invitación a", "Reenviaste la invitación a"],
      cancel_requested: ["pidió anular la invitación de", "Pediste anular la invitación de"],
      cancelled: ["anuló la invitación de", "Anulaste la invitación de"],
      rejected: ["no pudo invitar a", "No pudiste invitar a"],
      retry_scheduled: ["dejó para luego la invitación de", "Dejaste para luego la invitación de"],
      retry_requested: ["volvió a intentar la invitación de", "Volviste a intentar la invitación de"],
      adopted_resend_requested: ["pidió reenviar el correo de entrada de", "Pediste reenviar el correo de entrada de"],
      adopted_resent: ["reenvió el correo de entrada de", "Reenviaste el correo de entrada de"],
      adopted_resend_rejected: ["no pudo reenviar el correo de entrada de", "No pudiste reenviar el correo de entrada de"],
      adopted_resend_retry_scheduled: ["dejó para luego el correo de entrada de", "Dejaste para luego el correo de entrada de"],
      mfa_required: ["exigió segundo factor a", "Exigiste segundo factor a"],
      mfa_by_role: ["dejó el segundo factor según el puesto a", "Dejaste el segundo factor según el puesto a"],
      emergency_issued: ["abrió una entrada de emergencia para", "Abriste una entrada de emergencia para"],
      emergency_login: ["usó una entrada de emergencia para", "Usaste una entrada de emergencia para"],
      recovery_requested: ["pidió recuperar la cuenta de", "Pediste recuperar la cuenta de"],
      recovery_sent: ["envió un enlace de recuperación a", "Enviaste un enlace de recuperación a"],
      problem_deleted: ["borró un problema que contó", "Borraste un problema que contó"],
    },
    emailSet: (whom) => `Se actualizó el correo de ${whom} al entrar`, emailCleared: (whom) => `Se quitó el correo de ${whom} al entrar`,
    probe: { probe_created: "Se abrió una sesión de prueba de un módulo", probe_expired: "Caducó una sesión de prueba de un módulo", probe_revoked: "Se cerró una sesión de prueba de un módulo" },
    other: (who, action, whom) => `${who || "Tú"}: ${action}${whom ? ` (${whom})` : ""}`,
  },
});
