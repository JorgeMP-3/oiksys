import { APPS, ACTIONS } from './permissions.mjs';
import { ACTION_LABELS, INSTALLED } from './modules.mjs';

export const MY_PERMISSIONS_SCHEMA = 'oiksys.bff-my-permissions.v1';

// «My permissions» (bff.my-permissions@1): the caller's effective grants per app and action of
// oiksys.permisos.v1, with their active OikSys client scope. One snapshot; it fails closed (throws) if the person,
// their list of clients or the registry cannot be read. Any other grant that cannot be read is a no, as it is everywhere. It never returns who the person is, their
// role, nor where each grant comes from: only what a tool needs to show or hide things.
export async function myPermissions(permissions, userId) {
  return permissions.snapshot(async tx => {
    const person = await permissions.checkCatalogue(userId, tx);
    const apps = [];
    for (const app of APPS.filter(app => app.id !== 'agente')) {
      const installed = INSTALLED.get(app.id), labels = ACTION_LABELS[app.id];
      if (installed && !installed.roles.includes(person?.role)) continue;
      const actions = {};
      for (const action of labels ? Object.keys(labels) : ACTIONS) {
        if (app.por_cliente) {
          const { todos: all, clientes: clients } = await permissions.clients(userId, app.id, action, tx);
          if (typeof all !== 'boolean' || !Array.isArray(clients)
            || clients.some(id => typeof id !== 'string' || !/^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(id))) throw new Error('permisos_invalidos');
          actions[action] = { all, clients: [...clients].sort() };
        } else {
          const { permitido: allowed } = await permissions.check(userId, app.id, action, null, tx);
          if (typeof allowed !== 'boolean') throw new Error('permisos_invalidos');
          actions[action] = { all: allowed, clients: [] };
        }
      }
      apps.push({ id: app.id, per_client: app.por_cliente, actions,
        ...(labels ? { label: app.label, action_labels: labels } : {}) });
    }
    return { schema_version: MY_PERMISSIONS_SCHEMA, apps };
  });
}
