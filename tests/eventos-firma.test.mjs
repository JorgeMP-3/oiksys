// oiksys.eventos.v1 §8 (oiksys-app#672): Node signs the same as the module Eventos (Python), with the same vectors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const vectores = JSON.parse(readFileSync(new URL('../modulos/eventos/vectores-firma.json', import.meta.url), 'utf8'));

function firma(secreto, id, timestamp, cuerpo) {
  assert.ok(secreto.startsWith('whsec_'));
  const clave = Buffer.from(secreto.slice('whsec_'.length), 'base64');
  return 'v1,' + createHmac('sha256', clave).update(`${id}.${timestamp}.`).update(Buffer.from(cuerpo, 'utf8')).digest('base64');
}

test('los vectores compartidos dan la misma firma en Node', () => {
  assert.equal(vectores.schema, 'oiksys.eventos.vectores-firma.v1');
  assert.ok(vectores.casos.length >= 3);
  for (const caso of vectores.casos) {
    const esperada = caso.secretos.map(s => firma(s, caso.id, caso.timestamp, caso.cuerpo)).join(' ');
    assert.equal(esperada, caso.firma, caso.nota);
  }
});
