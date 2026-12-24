import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myPermissions } from '../src/my-permissions.mjs';
import { APPS } from '../src/permisos.mjs';

test('my permissions only exposes scopes and uses a single snapshot', async () => {
  const tx = {}, id = 'persona-privada', cliente = 'cl_00000000000000000000000001';
  const permisos = {
    snapshot: fn => fn(tx),
    comprobarCatalogo: async (persona, t) => { assert.equal(persona, id); assert.equal(t, tx); },
    clients: async (persona, app, accion, t) => {
      assert.equal(persona, id); assert.equal(t, tx);
      return { todos: false, clientes: app === 'anuncios' && accion === 'leer' ? [cliente] : [], registro_version: 3 };
    },
    check: async (persona, app, accion, target, t) => {
      assert.equal(persona, id); assert.equal(APPS.find(a => a.id === app)?.por_cliente, false); assert.equal(target, null); assert.equal(t, tx);
      return { permitido: accion === 'leer', fuente: 'persona' };
    },
  };
  const foto = await myPermissions(permisos, id);
  assert.equal(foto.schema_version, 'oiksys.bff-my-permissions.v1');
  assert.deepEqual(foto.apps.find(a => a.id === 'anuncios').actions.leer, { all: false, clients: [cliente] });
  assert.deepEqual(foto.apps.find(a => a.id === 'mcp'), { id: 'mcp', per_client: false,
    actions: { leer: { all: true, clients: [] }, editar: { all: false, clients: [] }, borrar: { all: false, clients: [] } } });
  assert.doesNotMatch(JSON.stringify(foto), /persona-privada|fuente|registro_version/);
  const clients = permisos.clients;
  permisos.clients = async () => ({ todos: false, clientes: ['no-es-cliente'] });
  await assert.rejects(myPermissions(permisos, id), /permisos_invalidos/);
  permisos.clients = clients;
  permisos.comprobarCatalogo = async () => { throw new Error('sin permisos'); };
  await assert.rejects(myPermissions(permisos, id), /sin permisos/);
});
