import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAdoptedEnrollments, adoptedRequestId } from '../modulos/equipo/web/admin-model.js';
const person = '00000000-0000-4000-8000-000000000001', request = '00000000-0000-4000-8000-000000000002';
const body = people => ({ schema_version: 'oiksys.adopted-enrollments.v1', people });
test('adopted list accepts a person without a directory entry and fails closed on invalid state', () => {
  assert.equal(parseAdoptedEnrollments(body([{user_id:person,state:'ready',request_id:null}])).get(person).state, 'ready');
  for (const row of [{user_id:person,state:'ready',request_id:request}, {user_id:person,state:'sent',request_id:null}, {user_id:person,state:'other',request_id:request}])
    assert.throws(() => parseAdoptedEnrollments(body([row])));
  assert.throws(() => parseAdoptedEnrollments(body([{user_id:person,state:'ready',request_id:null},{user_id:person,state:'ready',request_id:null}])));
});
test('browser persists and reuses the request before sending, or fails closed', () => {
  const values = new Map(), storage = { getItem: key => values.get(key) ?? null, setItem: (key,value) => values.set(key,value) };
  assert.equal(adoptedRequestId(storage, person, () => request).requestId, request);
  assert.equal(adoptedRequestId(storage, person, () => { throw new Error('must not generate again'); }).requestId, request);
  assert.throws(() => adoptedRequestId({ getItem: () => null, setItem: () => {} }, person, () => request));
});
