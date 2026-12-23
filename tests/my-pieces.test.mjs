import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myPieces } from '../src/my-pieces.mjs';

const client = 'cl_00000000000000000000000001';
const upstream = { schema_version: 'nexo-estudio.v2', next_cursor: { pending: 'next', to_review: null },
  pending: [{ work_item: { id: 'item', key: 'EX-1', name: 'Synthetic', href: '/demo/browse/EX-1/' },
    project: { id: 'project' }, phase: 'briefing', due_date: null, assignees: [{ email: 'private@example.test' }] }],
  to_review: [{ work_item: { id: 'review', key: 'EX-2', name: 'Review', href: '/demo/browse/EX-2/' },
    what: 'proposal', since: '2026-11-17T00:00:00Z', reviewers: [{ display_name: 'Private' }] }] };
const options = { workspace: 'demo', tokens: { access_token: 'synthetic' }, params: {},
  oauth: { section: async (...args) => { assert.equal(args[3].mine, '1'); return upstream; } },
  db: { query: async () => [{ project_id: 'project', client_id: client }] } };

test('projects Plane data without people and maps linked clients', async () => {
  const result = await myPieces(options);
  assert.equal(result.vinculado, true);
  assert.equal(result.pending[0].client_id, client);
  assert.deepEqual(Object.keys(result.pending[0]), ['id', 'identifier', 'name', 'plane_url', 'phase', 'client_id', 'due_date']);
  assert.deepEqual(Object.keys(result.to_review[0]), ['id', 'identifier', 'name', 'plane_url', 'what', 'since']);
  assert.equal(result.next_cursor.pending, 'next');
  assert.doesNotMatch(JSON.stringify(result), /private|reviewers|assignees/i);
  assert.equal((await myPieces({ ...options, db: { query: async () => [] } })).pending[0].client_id, null);
});

test('unlinked viewer is empty; errors never become an empty list', async () => {
  assert.deepEqual((await myPieces({ ...options, tokens: { provider: 'oidc' } })).pending, []);
  assert.equal((await myPieces({ ...options, tokens: { provider: 'oidc' } })).vinculado, false);
  await assert.rejects(myPieces({ ...options, oauth: { section: async () => { throw new Error('unavailable'); } } }));
  await assert.rejects(myPieces({ ...options, oauth: { section: async () => ({}) } }));
});
