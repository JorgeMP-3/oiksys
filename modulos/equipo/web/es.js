// Spanish interface text for agent permissions and their audit entries.
export default {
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
    registryHelp: "Quien tiene acceso a todos los clientes verá también los nuevos. Guarda los cambios de permisos antes de añadir uno.",
    help: "Solo quien está en el equipo puede tener un rol. Las personas sin clasificar entran como invitadas.",
    clients: "Aquí decides si las personas invitadas pueden entrar.",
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
};
