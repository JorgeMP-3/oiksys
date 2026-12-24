import { ORIGIN } from '../installation.mjs';
import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { cargarCatalogo, patronDeRuta } from '../catalogo/catalogo.mjs';
import { arrancar } from './servidor.mjs';

export async function personalToken(env = process.env, home = homedir()) {
  let value = env.OIKSYS_TOKEN;
  if (!value) {
    const file = await open(path.join(home, '.config/oiksys/token'), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const info = await file.stat();
      if (!info.isFile() || (info.mode & 0o7777) !== 0o600 || (process.getuid && info.uid !== process.getuid()) || info.size > 1024) throw new Error('El fichero del token debe ser tuyo y tener permisos 0600.');
      value = await file.readFile('utf8');
    } finally { await file.close(); }
  }
  value = value.trim();
  if (!/^oks_pat_[A-Za-z0-9_-]{43}$/.test(value)) throw new Error('El token personal no tiene el formato esperado.');
  return value;
}

export function localRequest(req, port) {
  const host = req.headers.host;
  if (typeof host !== 'string' || !new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]).has(host)) return false;
  return !req.headers.origin || req.headers.origin === `http://${host}`;
}

export async function arrancarReal({ puerto, interfacePort, manifiesto, token, fetchImpl = fetch, catalogo = cargarCatalogo(), shell = true }) {
  const routes = manifiesto.capacidades.map(({ id, version }) => {
    const matches = catalogo.capacidades.filter(cap => cap.id === id && cap.version === version && cap.metodo === 'GET');
    if (matches.length !== 1) throw new Error('El manifiesto contiene una capacidad que no está en el catálogo.');
    const cap = matches[0];
    return { ...cap, pattern: patronDeRuta(cap.ruta), names: [...cap.ruta.matchAll(/\{([^}]+)\}/g)].map(m => m[1]) };
  });
  const synthetic = shell ? await arrancar({ puerto: 0, silencioso: true }) : null;
  const server = createServer(async (req, res) => {
    const fail = (status, code) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'private, no-store' }).end(JSON.stringify({ error: { code } }));
    try {
      if (!localRequest(req, interfacePort())) return fail(403, 'forbidden');
      if (req.method !== 'GET') return fail(405, 'method_not_allowed');
      const raw = req.url ?? '', url = new URL(raw, 'http://localhost');
      if (!raw.startsWith('/') || raw.startsWith('//') || url.pathname !== raw.split('?')[0] || url.pathname.includes('//')) return fail(400, 'invalid_request');
      if (url.pathname === '/_shell/v1/shell.js' && synthetic) {
        const label = JSON.stringify(`Datos reales con los permisos de quien creó este token (${token.slice(0, 12)}…)`);
        return res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(`const host=document.querySelector('[data-oiksys-shell]');if(host){const bar=document.createElement('p');bar.className='sim-aviso';bar.textContent=${label};host.prepend(bar);}`);
      }
      if (synthetic && (url.pathname.startsWith('/_shell/') || ['/styles.css', '/nexo-ui.css', '/manifest.webmanifest'].includes(url.pathname))) {
        const response = await fetch(synthetic.url + raw, { redirect: 'manual' });
        return res.writeHead(response.status, { 'content-type': response.headers.get('content-type') ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(Buffer.from(await response.arrayBuffer()));
      }
      const found = routes.map(cap => ({ cap, match: cap.pattern.exec(url.pathname) })).filter(x => x.match);
      if (found.length !== 1) return fail(403, 'forbidden');
      const { cap, match } = found[0], params = new URLSearchParams(url.search);
      if ([...params.keys()].some(k => !cap.parametros.some(p => p.en === 'query' && p.nombre === k) || params.getAll(k).length !== 1)) return fail(400, 'invalid_request');
      for (let i = 0; i < cap.names.length; i++) {
        const value = match[i + 1];
        if (!/^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$/.test(value) || params.has(cap.names[i])) return fail(400, 'invalid_request');
        params.set(cap.names[i], value);
      }
      const target = new URL(`/api/kit/v1/capacidades/${cap.id}/${cap.version}`, ORIGIN);
      target.search = params.toString();
      const response = await fetchImpl(target, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(15000) });
      if (response.status >= 300 && response.status < 400) return fail(502, 'respuesta_invalida');
      const chunks = []; let bytes = 0;
      for await (const part of response.body ?? []) { bytes += part.length; if (bytes > 4 * 1024 * 1024) return fail(502, 'respuesta_invalida'); chunks.push(part); }
      return res.writeHead(response.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' }).end(Buffer.concat(chunks));
    } catch { if (!res.headersSent) fail(503, 'unavailable'); else res.end(); }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(puerto, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, cerrar: async () => { await new Promise(resolve => server.close(resolve)); await synthetic?.cerrar(); } };
}
