// oiksys.eventos.v1 §8: Node signs the same as the module Eventos (Python), with the same vectors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const vectors = JSON.parse(readFileSync(new URL('../modulos/eventos/vectores-firma.json', import.meta.url), 'utf8'));

function sign(secret, id, timestamp, body) {
  assert.ok(secret.startsWith('whsec_'));
  const key = Buffer.from(secret.slice('whsec_'.length), 'base64');
  return 'v1,' + createHmac('sha256', key).update(`${id}.${timestamp}.`).update(Buffer.from(body, 'utf8')).digest('base64');
}

test('the shared vectors give the same signature in Node', () => {
  assert.equal(vectors.schema, 'oiksys.eventos.vectores-firma.v1');
  assert.ok(vectors.casos.length >= 3);
  for (const sample of vectors.casos) {
    const expected = sample.secretos.map(s => sign(s, sample.id, sample.timestamp, sample.cuerpo)).join(' ');
    assert.equal(expected, sample.firma, sample.nota);
  }
});
