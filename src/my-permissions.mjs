import { APPS, ACTIONS } from './permissions.mjs';
import { ACTION_LABELS, INSTALLED } from './modules.mjs';

import { readable } from './people.mjs';
import { holdsAddress } from './characters.mjs';

// Only for the person's own profile. Resolve the writer of their current exceptions under the same membership
// rules as peopleOf. A system writer, guest or missing name stays anonymous. No previous scopes or identifiers.
async function writers(tx, permissions, id) {
  const membership = permissions.roles.membership, mode = await membership.current(tx);
  const rows = await tx.query(`SELECT p.app, p.action, p.updated_at, i.user_id, i.name, i.is_guest
    FROM permisos_persona p LEFT JOIN identities i ON i.user_id=p.updated_by
      AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=i.user_id)
    WHERE p.user_id=$1`, [id.toLowerCase()]);
  const names = new Map(), exceptions = new Map();
  for (const row of rows) {
    const actor = row.user_id, name = readable(row.name ?? '');
    if (actor && !names.has(actor) && name && !holdsAddress(name))
      names.set(actor, await membership.resolve(actor, row.is_guest, tx, false, mode) === false ? name : null);
    exceptions.set(row.app + ':' + row.action, { by: names.get(actor) ?? null, at: Number(row.updated_at) });
  }
  return exceptions;
}

export const MY_PERMISSIONS_SCHEMA = 'oiksys.bff-my-permissions.v1';

// «My permissions» (bff.my-permissions@1): the caller's effective grants per app and action of
// oiksys.permisos.v1, with their active OikSys client scope. One snapshot; it fails closed (throws) if the person,
// their list of clients or the registry cannot be read. Any other grant that cannot be read is a no, as it is everywhere. Without the session-only opt-in it never returns who the person is, their
// role, nor where each grant comes from: only what a tool needs to show or hide things.
export async function myPermissions(permissions, userId, { explain = false } = {}) {
  return permissions.snapshot(async tx => {
    const person = await permissions.checkCatalogue(userId, tx);
    const exceptions = explain && await writers(tx, permissions, userId);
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
        const grant = actions[action];
        if (explain && (grant.all || grant.clients.length)) {
          const source = person.sources[app.id]?.[action];
          if (source === 'rol') grant.origin = { kind: person.role ? 'role' : 'team' };
          if (source === 'persona') grant.origin = { kind: 'personal', ...exceptions.get(app.id + ':' + action) };
        }
      }
      apps.push({ id: app.id, per_client: app.por_cliente, actions,
        ...(labels ? { label: app.label, action_labels: labels } : {}) });
    }
    return { schema_version: MY_PERMISSIONS_SCHEMA, apps };
  });
}
