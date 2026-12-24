import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [dir, name] = process.argv.slice(2);
const client = (suffix) => `cl_${'0'.repeat(24)}${suffix}`;
let child;
try {
  const manifest = JSON.parse(await readFile(path.join(dir, 'oiksys-modulo.json'), 'utf8'));
  child = fork(fileURLToPath(new URL('./aislamiento-simulador.mjs', import.meta.url)), [dir], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('el simulador no arrancó a tiempo')), 60000);
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error('el simulador terminó antes de completar el aislamiento')); });
    child.once('message', (message) => { clearTimeout(timeout); resolve(message.url); });
  });
  const base = `${url}/api/m/${name}/notas`;
  const scope = manifest.datos_propios.alcance;
  const request = (method, person, clientId, text) => fetch(base + (clientId ? `?cliente=${clientId}` : ''), {
    method,
    headers: { cookie: `oiksys_sim_persona=${person}`, 'content-type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify({ texto: text }) } : {}),
    signal: AbortSignal.timeout(10000),
  });
  const state = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('estado del simulador agotó el plazo')), 10000);
    child.once('message', (message) => { clearTimeout(timer); message.error || !message.state ? reject(new Error(message.error || 'falta el estado del módulo')) : resolve(JSON.stringify(message.state)); });
    child.send('estado');
  });
  const allowed = scope === 'cliente' ? client('01') : null;
  const other = scope === 'cliente' ? client('02') : null;
  const baseline = await request('GET', 'ana', allowed);
  if (!baseline.ok) throw new Error(`no se pudo verificar GET /notas con una persona autorizada (${baseline.status})`);
  const rows = scope === 'cliente'
    ? [['ana', allowed, 'Nota norte'], ['ana', other, 'Nota sur']]
    : [['ana', null, 'Nota de Ana'], ['bruno', null, 'Nota de Bruno']];
  for (const [person, clientId, text] of rows) {
    const response = await request('POST', person, clientId, text);
    if (!response.ok) throw new Error(`no se pudo verificar POST /notas con una persona autorizada (${response.status})`);
  }
  const read = await request('GET', 'bruno', allowed);
  let result;
  try { result = await read.json(); } catch {}
  const expected = scope === 'cliente' ? 'Nota norte' : 'Nota de Bruno';
  if (!read.ok || !Array.isArray(result?.notas) || (scope !== 'herramienta' && (result.notas.length !== 1 || result.notas[0]?.text !== expected))) {
    console.error('GET /notas no devuelve exactamente las notas del cliente o persona autorizada');
    process.exitCode = 1;
  }
  for (const method of ['GET', 'POST']) {
    const before = method === 'POST' ? await state() : null;
    const response = await request(method, 'bruno', client('02'), 'Nota denegada');
    const after = method === 'POST' ? await state() : null;
    if (method === 'POST' && before !== after) {
      console.error('POST /notas denegado modificó el estado almacenado');
      process.exitCode = 1;
    }
    let body;
    try { body = await response.json(); } catch {}
    const errorOnly = body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 1 && body.error && typeof body.error === 'object' && Object.keys(body.error).length === 1 && typeof body.error.code === 'string';
    if (![403, 404].includes(response.status) || !errorOnly) {
      console.error(`una persona puede leer o escribir datos de un cliente que no ve (${method} /notas: ${response.status} o respuesta con datos)`);
      process.exitCode = 1;
    }
  }
  if (child.exitCode !== null || child.signalCode !== null) throw new Error('el simulador terminó antes de completar el aislamiento');
  if (!process.exitCode) console.log('aislamiento completado');
} catch (error) {
  console.error(`no se pudo comprobar el aislamiento de clientes: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.send('cerrar', () => {});
    const timer = setTimeout(() => child.kill(), 5000);
    await new Promise((resolve) => child.once('exit', resolve));
    clearTimeout(timer);
  }
}
