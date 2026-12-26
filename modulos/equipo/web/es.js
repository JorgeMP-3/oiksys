// Spanish interface text for agent permissions and their audit entries.
import * as installation from "./installation.js?v=asset-cache-1411";

// Guest accounts are people. The local directory may instead be a register of animals, buildings or other records.
const local = installation.PLANE === null;
const messages = {
  directory: {
    name: local ? "Persona invitada" : "Cliente", title: "Clientes", one: "cliente", many: "clientes",
    all: "Todos los clientes", some: "Algunos clientes", allScope: "todos los clientes", for: "Clientes para",
    down: "El registro de clientes no está disponible ahora. Vuelve a cargar para editar permisos.",
    empty: "No hay clientes activos en el registro.",
    accountsDown: local ? "La lista de personas invitadas no está disponible ahora." : "La lista de clientes no está disponible ahora.",
    nobody: local ? "Todavía no ha entrado ninguna persona invitada." : "Todavía no ha entrado ningún cliente.",
    saved: local ? "Guardado. Se aplica al siguiente acceso de cada persona." : "Guardado. Vale desde la siguiente petición de cada cliente.",
  },
  classification: {
    owner: "Equipo · Propietario",
    unavailable: "No se ha podido actualizar la lista de personas. Recarga la página.",
    denied: "Ya no puedes consultar esta lista. Comprueba tu sesión y tus permisos.",
  },
  local: {
    team: "Personas",
    permissions: "Elige qué clientes puede consultar cada persona y qué herramientas puede usar. Los permisos del rol se aplican salvo que definas una excepción.",
    registry: "Registro de clientes",
    clientName: "Nombre del cliente",
    addClient: "Añadir cliente",
    clientAdded: name => "Se ha añadido " + name + ". Revisa quién tiene acceso.",
    clientInvalid: "Escribe un nombre de hasta 200 caracteres sin dirección de correo.",
    clientFailed: "No se pudo confirmar el alta. Revisa el registro antes de volver a intentarlo.",
    registryHelp: "El permiso para todos los clientes incluye las altas futuras. Guarda los cambios de permisos antes de continuar.",
    help: "Solo quien está en el equipo puede tener un rol. Las personas sin clasificar entran como invitadas.",
    clients: "El registro de clientes está en Permisos. Aquí decides si las personas invitadas pueden entrar.",
    fixed: "En Ajustes puedes elegir qué roles administran el portal.",
    confirm: (name, action) => action === "desactivar"
      ? `¿Dar de baja a ${name}? Se cerrarán sus sesiones.`
      : `¿Reactivar a ${name}? Podrá volver a entrar con su cuenta.`,
  },
  directoryPermission: "Permite ver el nombre y la referencia del cliente. El acceso a sus aplicaciones y proyectos se decide por separado.",
  connectorPermission: "Lo que su agente puede hacer por el MCP, además de lo que dé cada aplicación. Sin esto, su agente no hace nada.",
  agentPermissions: {
    mode: 'Por agente', agent: 'Agente', paused: ' · pausado', none: 'No hay agentes.',
    summary: 'Permisos propios del agente para consultar datos.',
    actions: { usar: 'Usar', contexto: 'Contexto', crear: 'Crear', administrar: 'Administrar' },
    auditSubject: name => `los permisos del agente ${name}`,
  },
  invitationCompleted: "Alta completada",
  invitationsNeedFactor: "Para ver las invitaciones o invitar hay que entrar con el segundo factor. Sal y vuelve a entrar con él.",
  // The log. An order run on the server names nobody: the person who runs it is not in the directory.
  audit: {
    host: "Quien administra el servidor",
    identity: {
      recovery_requested: "pidió recuperar la cuenta de", recovery_sent: "envió un enlace de recuperación a",
      enrollment_factor_optional_by_role: "invitó sin exigir segundo factor, por su rol, a",
    },
    emailSet: name => `Se actualizó el correo de ${name} al entrar`,
    emailCleared: name => `Se quitó el correo de ${name} al entrar`,
    probe: { probe_created: "Se abrió una sesión de prueba de un módulo", probe_expired: "Caducó una sesión de prueba de un módulo",
      probe_revoked: "Se cerró una sesión de prueba de un módulo" },
    client: {
      client_created: (who, client) => `${who} añadió el cliente ${client}`,
      client_renamed: (who, client, before, after) => `${who} cambió el nombre de un cliente: ${before} → ${after}`,
      client_archived: (who, client) => `${who} archivó el cliente ${client}`,
      client_restored: (who, client) => `${who} recuperó el cliente ${client}`,
      plane_linked: (who, client) => `${who} enlazó con Plane el cliente ${client}`,
      plane_unlinked: (who, client) => `${who} quitó el enlace con Plane del cliente ${client}`,
    },
  },
};
// In a standalone installation the portal also supplies its vocabulary to this panel.
export default installation.catalogue?.(messages) ?? messages;
