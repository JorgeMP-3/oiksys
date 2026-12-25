// Spanish interface text for agent permissions and their audit entries.
export default {
  local: {
    team: "Personas",
    help: "Solo quien está en el equipo puede tener un rol. Las personas sin clasificar entran como invitadas.",
    clients: "Aquí decides si las personas invitadas pueden entrar.",
    fixed: "En Ajustes puedes elegir qué roles administran el portal.",
    confirm: (name, action) => action === "desactivar"
      ? `¿Dar de baja a ${name}? Se cerrarán sus sesiones.`
      : `¿Reactivar a ${name}? Podrá volver a entrar con su cuenta.`,
  },
  agentPermissions: {
    mode: 'Por agente', agent: 'Agente', paused: ' · pausado', none: 'No hay agentes.',
    summary: 'Permisos propios del agente para consultar datos.',
    actions: { usar: 'Usar', contexto: 'Contexto', crear: 'Crear', administrar: 'Administrar' },
    auditSubject: name => `los permisos del agente ${name}`,
  },
};
