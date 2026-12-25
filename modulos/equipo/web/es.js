// Spanish interface text for agent permissions and their audit entries.
export default {
  localAccounts: {
    help: "El rol decide qué secciones ve cada persona. Al darla de baja se cierran sus sesiones.",
    remove: name => `Dar de baja a ${name} y cerrar sus sesiones. Podrás reactivar su cuenta.`,
    activate: name => `Reactivar la cuenta de ${name}. Podrá volver a entrar.`,
  },
  agentPermissions: {
    mode: 'Por agente', agent: 'Agente', paused: ' · pausado', none: 'No hay agentes.',
    summary: 'Permisos propios del agente para consultar datos.',
    actions: { usar: 'Usar', contexto: 'Contexto', crear: 'Crear', administrar: 'Administrar' },
    auditSubject: name => `los permisos del agente ${name}`,
  },
};
