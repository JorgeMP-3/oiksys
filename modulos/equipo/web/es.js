// Spanish interface text for agent permissions and their audit entries.
export default {
  agentPermissions: {
    mode: 'Por agente', agent: 'Agente', paused: ' · pausado', none: 'No hay agentes.',
    summary: 'Permisos propios del agente para consultar datos.',
    actions: { usar: 'Usar', contexto: 'Contexto', crear: 'Crear', administrar: 'Administrar' },
    auditSubject: name => `los permisos del agente ${name}`,
  },
  invitationCompleted: "Alta completada",
};
