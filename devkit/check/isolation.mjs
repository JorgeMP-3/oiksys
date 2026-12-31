// The isolation of a full module, from outside: it starts the module and its simulator in processes of their own, writes
// notes as two people and looks at what each one gets. check.mjs runs it and waits for "isolation complete".
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import es from './es.mjs';

const [dir, name] = process.argv.slice(2);
const client = (suffix) => `cl_${'0'.repeat(24)}${suffix}`;
let child;
try {
  const manifest = JSON.parse(await readFile(path.join(dir, 'oiksys-modulo.json'), 'utf8'));
  child = fork(fileURLToPath(new URL('./isolation-simulator.mjs', import.meta.url)), [dir], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(es.simulatorLate)), 60000);
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error(es.simulatorEnded)); });
    child.once('message', (message) => { clearTimeout(timeout); resolve(message.url); });
  });
  const base = `${url}/api/m/${name}/notes`;
  const scope = manifest.datos_propios.alcance;
  const request = (method, person, clientId, text) => fetch(base + (clientId ? `?cliente=${clientId}` : ''), {
    method,
    headers: { cookie: `oiksys_sim_persona=${person}`, 'content-type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify({ text }) } : {}),
    signal: AbortSignal.timeout(10000),
  });
  const state = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(es.stateLate)), 10000);
    child.once('message', (message) => { clearTimeout(timer); message.error || !message.state ? reject(new Error(message.error || es.stateMissing)) : resolve(JSON.stringify(message.state)); });
    child.send('state');
  });
  const allowed = scope === 'cliente' ? client('01') : null;
  const other = scope === 'cliente' ? client('02') : null;
  const baseline = await request('GET', 'ana', allowed);
  if (!baseline.ok) throw new Error(es.cannotVerifyGet(baseline.status));
  const rows = scope === 'cliente'
    ? [['ana', allowed, 'North note'], ['ana', other, 'South note']]
    : [['ana', null, "Ana's note"], ['bruno', null, "Bruno's note"]];
  for (const [person, clientId, text] of rows) {
    const response = await request('POST', person, clientId, text);
    if (!response.ok) throw new Error(es.cannotVerifyPost(response.status));
  }
  const read = await request('GET', 'bruno', allowed);
  let result;
  try { result = await read.json(); } catch {}
  const expected = scope === 'cliente' ? 'North note' : "Bruno's note";
  if (!read.ok || !Array.isArray(result?.notes) || (scope !== 'herramienta' && (result.notes.length !== 1 || result.notes[0]?.text !== expected))) {
    console.error(es.wrongNotes);
    process.exitCode = 1;
  }
  // The rows of all the clients together, if the module has that route: only those of the clients that the person sees.
  if (scope === 'cliente') {
    const all = await fetch(`${base}/all`, { headers: { cookie: 'oiksys_sim_persona=bruno' }, signal: AbortSignal.timeout(10000) });
    let rows;
    try { rows = (await all.json()).notes; } catch {}
    if (all.status !== 404 && (!all.ok || !Array.isArray(rows) || rows.length !== 1 || rows[0]?.text !== 'North note')) {
      console.error(es.wrongAll);
      process.exitCode = 1;
    }
  }
  for (const method of ['GET', 'POST']) {
    const before = method === 'POST' ? await state() : null;
    const response = await request(method, 'bruno', client('02'), 'Denied note');
    const after = method === 'POST' ? await state() : null;
    if (method === 'POST' && before !== after) {
      console.error(es.deniedWrote);
      process.exitCode = 1;
    }
    let body;
    try { body = await response.json(); } catch {}
    const errorOnly = body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 1 && body.error && typeof body.error === 'object' && Object.keys(body.error).length === 1 && typeof body.error.code === 'string';
    if (![403, 404].includes(response.status) || !errorOnly) {
      console.error(es.otherClientVisible(method, response.status));
      process.exitCode = 1;
    }
  }
  if (child.exitCode !== null || child.signalCode !== null) throw new Error(es.simulatorEnded);
  if (!process.exitCode) console.log('isolation complete');
} catch (error) {
  console.error(es.isolationFailed(error.message));
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.send('close', () => {});
    const timer = setTimeout(() => child.kill(), 5000);
    await new Promise((resolve) => child.once('exit', resolve));
    clearTimeout(timer);
  }
}
