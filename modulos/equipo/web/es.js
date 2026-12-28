// Spanish interface text for agent permissions and their audit entries.
import { agree, clientText, phrase } from "./words.js?v=asset-cache-1411";
export default {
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
    help: "Solo quien está en el equipo puede tener un rol. Las personas sin clasificar entran como invitadas.",
    clients: "Aquí decides si las personas invitadas pueden entrar.",
    fixed: "En Ajustes puedes elegir qué roles administran el portal.",
    confirm: (name, action) => action === "desactivar"
      ? `¿Dar de baja a ${name}? Se cerrarán sus sesiones.`
      : `¿Reactivar a ${name}? Podrá volver a entrar con su cuenta.`,
  },
  directoryPermission: clientText("Permite ver el nombre y la referencia del cliente. El acceso a sus aplicaciones y proyectos se decide por separado."),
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
    agent: {
      agent_ended: (who, program, person) => `${who} desconectó ${program}, el agente de ${person}`,
      agent_end_requested: (who, program, person) => `${who} pidió desconectar ${program}, el agente de ${person}. El conector no lo confirmó`,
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
