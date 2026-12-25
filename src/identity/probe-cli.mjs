// It is run with docker exec in the BFF; cookies and bodies live only in memory.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { RegistroHerramientas } from '../herramientas.mjs';
import { privateFile, loadDatabaseConfig, loadHerramientasConfig } from '../config.mjs';
import { INSTALLATION } from '../installation.mjs';
import { currentSettings } from '../settings.mjs';
import { connect, ready } from '../db.mjs';
import { startProbe, endProbe, probePaths, removeAllProbes, filteredCorrectly } from './sonda.mjs';

const [module, mode, client, argument] = process.argv.slice(2);
const file = module === 'herramienta' ? mode : argument;
if (module !== 'retirar' && module !== 'herramienta' && (!['previo', 'panel'].includes(mode) || (module === 'anuncios' && file !== undefined)
  || (module === 'tableros' && file === undefined))) {
  console.error('uso: sonda-cli <anuncios|tableros> <previo|panel> <cliente-cl_> [fichero-creatividad]'); process.exit(2);
}
try { if (module === 'herramienta' && (process.argv.length !== 5 || argument !== undefined)) throw new Error(); if (module === 'retirar') { if (process.argv.length !== 3) throw new Error(); } else probePaths(module, client, file); } catch { console.error('argumentos inválidos'); process.exit(2); }
let db, probe;
try {
  db = connect(await loadDatabaseConfig());
  if (!await ready(db)) throw new Error('esquema');
  const key = (await privateFile(currentSettings().OIKSYS_TOKEN_KEY_FILE)).data;
  if (module === 'retirar') {
    await removeAllProbes({ db, key });
    console.log('Sondas retiradas');
  } else {
  const config = module === 'herramienta' ? loadHerramientasConfig() : null;
  const registry = config ? new RegistroHerramientas({ ...config, db }) : null;
  probe = await startProbe({ db, key, module, client, file, registry });
  const get = async (path, session, body = false) => {
    const headers = { host: INSTALLATION.host };
    if (session) headers.cookie = '__Host-nexo=' + session.cookie;
    const response = await fetch('http://proxy:8080' + path, { headers, redirect: 'manual', signal: AbortSignal.timeout(25000) });
    const data = body && response.status === 200 ? await response.json() : (await response.body?.cancel(), null);
    return { status: response.status, location: response.headers.get('location'), data };
  };
  const verify = (value, wanted, label) => {
    if (value !== wanted) throw new Error(label + ': HTTP ' + value + ', esperado ' + wanted);
    console.log(label + ': ' + wanted);
  };
  const [a, b] = probe.sessions;
  if (module === 'herramienta') {
    const anonymous = await get(probe.paths[0]);
    verify(anonymous.status, 302, 'No session: page');
    if (anonymous.location !== '/?' + new URLSearchParams({ next: probe.paths[0] })) throw new Error('unexpected login redirect');
    verify((await get(probe.paths[1])).status, 401, 'No session: menu');
    verify((await get(probe.paths[0], a)).status, 200, 'A: page');
    verify((await get(probe.paths[0], b)).status, 404, 'B: page denied');
    const first = await get(probe.paths[1], a, true), second = await get(probe.paths[1], b, true);
    verify(first.status, 200, 'A: menu'); verify(second.status, 200, 'B: menu');
    if (!filteredCorrectly(module, file, first.data, second.data)) throw new Error('filtrado incorrecto');
    console.log('Menu filtering: correct');
    const active = await registry.activa(file);
    async function asset(dir, prefix = '') {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const name = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) { const found = await asset(join(dir, entry.name), name); if (found) return found; }
        else if (entry.isFile() && !/\.html$/i.test(name) && name !== 'oiksys-modulo.json' && await registry.fichero(file, name)) return name;
      }
      return null;
    }
    const found = active && await asset(active.dir);
    if (!found) throw new Error('asset unavailable');
    verify((await get(`/m/${file}/${found}`)).status, 200, 'Public asset smoke check');
  } else {
  verify((await get(`/api/${module}/v1/sonda-sin-sesion`)).status, 401, 'Sin sesión');
  if (mode === 'previo') {
    for (const [label, session] of [['A', a], ['B', b]])
      verify((await get(probe.paths[1], session)).status, 200, label + ': identidad aceptada');
  } else {
    verify((await get(probe.paths[0], a)).status, 200, 'A: lectura');
    verify((await get(probe.paths[0], b)).status, module === 'anuncios' ? 404 : 403,
      module === 'anuncios' ? 'B: 404 esperado por diseño de Anuncios' : 'B: lectura denegada');
    const first = await get(probe.paths[1], a, true), second = await get(probe.paths[1], b, true);
    verify(first.status, 200, 'A: lista'); verify(second.status, 200, 'B: lista');
    if (!filteredCorrectly(module, client, first.data, second.data)) throw new Error('filtrado incorrecto');
    console.log('Filtrado: correcto');
  }
  }
  }
} catch (error) {
  // The transport and database errors may include a URL or credentials: they are never printed.
  console.error(/^([^:]+: HTTP \d+, esperado \d+|filtrado incorrecto)$/.test(error.message) ? error.message : 'Sonda fallida; comprobar servicio y configuración');
  process.exitCode = 1;
} finally {
  if (db && probe) try { await endProbe({ db, probe }); }
  catch { console.error('No se pudo retirar la sonda; las sesiones caducan, revisar la base'); process.exitCode = 1; }
  if (db) try { await db.close(); } catch { console.error('No se pudo cerrar la conexión'); process.exitCode = 1; }
}
