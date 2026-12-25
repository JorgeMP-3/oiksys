import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myPermissions } from '../src/my-permissions.mjs';
import { APPS } from '../src/permisos.mjs';

test('my permissions only exposes scopes and uses a single snapshot', async () => {
  const tx = {}, id = 'persona-privada', client = 'cl_00000000000000000000000001';
  const permissions = {
    snapshot: fn => fn(tx),
    comprobarCatalogo: async (person, t) => { assert.equal(person, id); assert.equal(t, tx); },
    clients: async (person, app, action, t) => {
      assert.equal(person, id); assert.equal(t, tx);
      return { todos: false, clientes: app === 'anuncios' && action === 'leer' ? [client] : [], registro_version: 3 };
    },
    check: async (person, app, action, target, t) => {
      assert.equal(person, id); assert.equal(APPS.find(a => a.id === app)?.por_cliente, false); assert.equal(target, null); assert.equal(t, tx);
      return { permitido: action === 'leer', fuente: 'persona' };
    },
  };
  const snapshot = await myPermissions(permissions, id);
  assert.equal(snapshot.schema_version, 'oiksys.bff-my-permissions.v1');
  assert.deepEqual(snapshot.apps.find(a => a.id === 'anuncios').actions.leer, { all: false, clients: [client] });
  assert.deepEqual(snapshot.apps.find(a => a.id === 'mcp'), { id: 'mcp', per_client: false,
    actions: { leer: { all: true, clients: [] }, editar: { all: false, clients: [] }, borrar: { all: false, clients: [] } } });
  assert.doesNotMatch(JSON.stringify(snapshot), /persona-privada|fuente|registro_version/);
  const clients = permissions.clients;
  permissions.clients = async () => ({ todos: false, clientes: ['no-es-cliente'] });
  await assert.rejects(myPermissions(permissions, id), /permisos_invalidos/);
  permissions.clients = clients;
  permissions.comprobarCatalogo = async () => { throw new Error('no permissions'); };
  await assert.rejects(myPermissions(permissions, id), /no permissions/);
});
