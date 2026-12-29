// Spanish interface text for agent permissions and their audit entries.
import { agree, clientText, phrase } from "./words.js?v=asset-cache-1411";
const few = names => names.slice(0, 2).join(names.length > 2 ? ", " : " y ") + (names.length > 2 ? ` y ${names.length - 2} más` : "");
export default {
  ownerOnly: {
    people: "Solo un propietario puede nombrar, invitar o dar de baja a quien administra el portal.",
    account: "Solo un propietario puede cambiar esta cuenta.",
    setting: "Solo un propietario puede elegir qué roles administran el portal.",
    access: "Solo un propietario puede cambiar el acceso de los roles que administran el portal.",
    role: "Este rol administra el portal. Solo un propietario puede cambiar sus permisos.",
    person: "Esta persona administra el portal. Solo un propietario puede cambiar sus permisos.",
    self: "Administras el portal. Solo un propietario puede cambiar tus permisos.",
    unavailable: "No se pudo comprobar qué roles administran el portal. Recarga la página para hacer cambios.",
    classification: { team: "Equipo", client: "Invitada", unknown: "Sin clasificar" },
  },
  classification: {
    owner: "Equipo · Propietario",
    unavailable: "No se ha podido actualizar la lista de personas. Recarga la página.",
    denied: "Ya no puedes consultar esta lista. Comprueba tu sesión y tus permisos.",
  },
  local: {
    team: "Personas",
    permissions: clientText("Elige qué clientes puede consultar cada persona y qué herramientas puede usar. Los permisos del rol se aplican salvo que definas una excepción."),
    registry: clientText("Registro de clientes"),
    clientName: clientText("Nombre del cliente"),
    addClient: clientText("Añadir cliente"),
    clientAdded: name => "Se ha añadido " + name + ". Revisa quién tiene acceso.",
    clientInvalid: "Escribe un nombre de hasta 200 caracteres sin dirección de correo.",
    clientFailed: "No se pudo confirmar el alta. Revisa el registro antes de volver a intentarlo.",
    registryHelp: clientText(agree("Quien tiene acceso a todos los clientes verá también los nuevos. Guarda los cambios de permisos antes de añadir uno.", "Quien tiene acceso a todos los clientes verá también las nuevas. Guarda los cambios de permisos antes de añadir una.")),
    directoryPermission: clientText("El límite de las demás aplicaciones: ninguna da un cliente que no esté aquí. Los agentes de la empresa van aparte."),
    help: "Solo quien está en el equipo puede tener un rol. Las personas sin clasificar entran como invitadas.",
    clients: "Aquí decides si las personas invitadas pueden entrar.",
    fixed: "En Ajustes puedes ver qué roles administran el portal.",
    confirm: (name, action) => action === "desactivar"
      ? `¿Dar de baja a ${name}? Se cerrarán sus sesiones.`
      : `¿Reactivar a ${name}? Podrá volver a entrar con su cuenta.`,
  },
  directoryPermission: clientText("El límite de las demás aplicaciones: ninguna da un cliente que no esté aquí. Sus proyectos de Plane, las webs y los agentes de la empresa van aparte."),
  // The list «Clientes» as the limit. `label` is the name of that row, and `names` the clients that it does not have.
  limit: {
    later: clientText(agree("Los clientes que se creen después y los archivados que se recuperen no entran solos: hay que marcarlos.", "Los clientes que se creen después y las archivadas que se recuperen no entran solas: hay que marcarlas.")),
    empty: label => phrase`No da ningún cliente: la lista «${label}» está vacía.`,
    all: (label, count) => count === 1 ? phrase`Solo el cliente de «${label}».` : phrase`Solo los ${count} clientes de «${label}».`,
    outside: (label, names) => {
      const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? ` y ${names.length - 3} más` : "");
      return names.length === 1 ? `Aquí no vale para ${shown}: no está en «${label}».` : `Aquí no vale para ${shown}: no están en «${label}».`;
    },
    // Above the permissions: how many roles and people have a client in an application that is not in their list.
    given: (label, roles, people) => {
      const many = roles + people > 1, who = [roles && (roles === 1 ? "1 rol" : `${roles} roles`), people && (people === 1 ? "1 persona" : `${people} personas`)].filter(Boolean).join(" y ");
      return `${who} ${many ? "tienen" : "tiene"} ` + phrase`en una aplicación algún cliente que no está en su lista «${label}», y ahí ` + (many ? agree("no lo ven. Si se les quitó a propósito, está bien así. Si deben verlo, márcalo en su lista.", "no la ven. Si se les quitó a propósito, está bien así. Si deben verla, márcala en su lista.")
        : agree("no lo ve. Si se le quitó a propósito, está bien así. Si debe verlo, márcalo en su lista.", "no la ve. Si se le quitó a propósito, está bien así. Si debe verla, márcala en su lista."));
    },
    role: label => `Rol ${label}`,
    where: (clients, apps) => `${few(clients)}, en ${few(apps)}`,
    // In the list of a role that is about to change: the people of that role to whom the change does not reach.
    own: people => people === 1 ? "Este cambio no llega a 1 persona con este rol: tiene su propia lista y se queda como está. Si también es para ella, cambia la suya."
      : `Este cambio no llega a ${people} personas con este rol: tienen su propia lista y se quedan como están. Si también es para ellas, cambia la de cada una.`,
    ownUnknown: "Ahora no se puede saber qué personas con este rol tienen su propia lista. A ellas no les llega este cambio.",
    see: count => `Ver quiénes son (${count})`,
    tooMany: (max, all) => phrase`No se ha guardado: en una lista caben hasta ${max} clientes. Elige «${all}» o acorta la lista.`,
    tooBig: "No se ha guardado: son demasiados cambios de una vez. Hazlos por partes.",
  },
  connectorPermission: "Lo que puede hacer el agente de cada persona, además de lo que dé cada aplicación. Sin esto, su agente no hace nada. Con «Editar» puede preguntar a otras áreas y preparar respuestas, que siempre aprueba una persona.",
  // Where there is something else that an agent may write in.
  connectorOpensMore: "«Editar» también le deja cambiar cosas en las demás aplicaciones, donde su persona pueda y lo aceptara al conectarlo.",
  agentPermissions: {
    mode: 'Por agente', agent: 'Agente', paused: ' · pausado', none: 'No hay agentes.',
    summary: 'Permisos propios del agente para consultar datos.',
    actions: { usar: 'Usar', contexto: 'Contexto', crear: 'Crear', administrar: 'Administrar' },
    auditSubject: name => `los permisos del agente ${name}`,
  },
  // The agents of the people («Agentes conectados»), and not the ones of the company («Agentes», the link of the header).
  agents: {
    tab: "Agentes conectados",
    help: "Los programas, como Claude Code o Codex, que cada persona ha conectado para que trabajen por ella. Ninguno puede hacer más de lo que puede su persona.",
    again: "Desconectar corta el agente en ese momento, pero su persona puede volver a conectarlo. Para impedirlo, elige en Permisos a la persona y pon «No» en «Leer» de Agentes.",
    loading: "Cargando los agentes…", retry: "Reintentar",
    unavailable: "Ahora no se puede saber qué agentes hay conectados: el servicio que los guarda no responde.",
    none: "Ahora no hay ningún agente conectado.",
    count: (agents, people) => `${agents === 1 ? "1 agente conectado" : agents + " agentes conectados"}, de ${people === 1 ? "1 persona" : people + " personas"}.`,
    columns: { program: "Agente", person: "De quién es", since: "Desde", last: "Última vez que entró", may: "Qué puede hacer", action: "Acción", ended: "Cuándo", why: "Por qué" },
    noName: "Sin nombre", you: " (tú)", never: "Todavía no ha entrado", noDate: "Sin fecha",
    onDevice: "Nombre sin comprobar", elsewhere: host => `Nombre sin comprobar. Está en ${host}`,
    backed: host => host ? `Comprobado. Está en ${host}` : "Su sitio está comprobado",
    apps: { plane: "Plane", anuncios: "Anuncios", crm: "CRM", tableros: "Tableros", context: "lo que sabemos" },
    may: { nothing: "Nada", read: "Solo leer", write: "Leer y cambiar", readIn: list => `Leer ${list}`, writeIn: list => `Leer y cambiar ${list}`, erase: "Borrar",
      asks: "Leer lo que sabemos, preguntar a otras áreas y preparar respuestas" },
    end: "Desconectar", endOf: (program, person) => `Desconectar ${program}, de ${person}`,
    confirm: (program, person) => `¿Desconectar ${program}, de ${person}? Se rechazará lo siguiente que pida. Su persona puede volver a conectarlo mientras tenga permiso.`,
    ending: "Desconectando…",
    done: (program, person) => `${program}, de ${person}, está desconectado.`,
    still: (program, person) => `No se ha podido desconectar ${program}, de ${person}. Sigue conectado: vuelve a intentarlo.`,
    unknown: (program, person) => `No se sabe si ${program}, de ${person}, ha quedado desconectado: el servicio que guarda los agentes no responde.`,
    past: count => `Desconectados en los últimos 30 días (${count})`,
    why: { person: "Lo desconectó su persona", administrator: "Lo desconectó quien administra", access: "Cambió el acceso de su persona o se recuperó una copia de seguridad",
      program: "Se desconectó el propio programa", expired: "90 días sin entrar" },
  },
  invitationCompleted: "Alta completada",
  invitationsNeedFactor: "Para ver las invitaciones o invitar hay que entrar con el segundo factor. Sal y vuelve a entrar con él.",
  // The log. An order run on the server names nobody: the person who runs it is not in the directory.
  audit: {
    host: "Quien administra el servidor",
    // The lists that the update wrote so that nobody lost anything (docs/contracts/oiksys-permisos-v1.md).
    update: "La actualización del portal",
    identity: {
      recovery_requested: "pidió recuperar la cuenta de", recovery_sent: "envió un enlace de recuperación a",
      enrollment_factor_optional_by_role: "invitó sin exigir segundo factor, por su rol, a",
    },
    agent: {
      agent_ended: (who, program, person) => `${who} desconectó ${program}, el agente de ${person}`,
      agent_end_requested: (who, program, person) => `${who} pidió desconectar ${program}, el agente de ${person}, sin respuesta del conector`,
    },
    emailSet: name => `Se actualizó el correo de ${name} al entrar`,
    emailCleared: name => `Se quitó el correo de ${name} al entrar`,
    probe: { probe_created: "Se abrió una sesión de prueba de un módulo", probe_expired: "Caducó una sesión de prueba de un módulo",
      probe_revoked: "Se cerró una sesión de prueba de un módulo" },
    client: {
      client_created: (who, client) => phrase`${who} añadió el cliente ${client}`,
      client_renamed: (who, client, before, after) => phrase`${who} cambió el nombre de un cliente: ${before} → ${after}`,
      client_archived: (who, client) => phrase`${who} archivó el cliente ${client}`,
      client_restored: (who, client) => phrase`${who} recuperó el cliente ${client}`,
      plane_linked: (who, client) => phrase`${who} enlazó con Plane el cliente ${client}`,
      plane_unlinked: (who, client) => phrase`${who} quitó el enlace con Plane del cliente ${client}`,
    },
  },
};
