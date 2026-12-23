const hasCsrf = value => value && typeof value === 'object' && Object.entries(value).some(([key, child]) => /csrf/i.test(key) || hasCsrf(child));
const ROUTES = new Set(['/api/sections/notices', '/api/sections/notifications', '/api/sections/inbox', '/api/sections/plan']);

export function personCache({ ttl = 0, now = Date.now, limit = 1000 } = {}) {
  const entries = new Map();
  let generation = 0, writes = 0;
  const ttlFor = path => typeof ttl === 'number' ? ttl : (ttl[path] ?? 0);
  const enabled = typeof ttl === 'number' ? ttl > 0 : Object.values(ttl).some(value => value > 0);
  const clear = () => { generation++; entries.clear(); };
  return {
    enabled: path => ROUTES.has(path) && ttlFor(path) > 0,
    beginWrite() { if (enabled) { writes++; clear(); } },
    endWrite() { if (enabled) { clear(); writes--; } },
    dropSession(session) { if (enabled) { generation++; for (const [key, entry] of entries) if (entry.session === session) entries.delete(key); } },
    async read({ method, url, person, session, role, guest, version, headers }, load) {
      const routeTtl = ttlFor(url.pathname);
      if (!routeTtl || method !== 'GET' || !ROUTES.has(url.pathname)) return load();
      const params = new URLSearchParams(url.searchParams); params.sort();
      const key = JSON.stringify([url.pathname, params.toString(), person, session, role, guest, version]);
      const entry = entries.get(key);
      if (!writes && entry && entry.expires > now()) return { ...entry.result, body: structuredClone(entry.result.body), cache: 'hit' };
      if (entry) entries.delete(key);
      const started = generation;
      const result = await load();
      const body = JSON.stringify(result.body);
      if (!writes && started === generation && result.status === 200 && !headers()['set-cookie']
          && !hasCsrf(result.body)) {
        if (entries.size >= limit) entries.delete(entries.keys().next().value);
        entries.set(key, { session, expires: now() + routeTtl, result: { status: result.status, body: JSON.parse(body) } });
      }
      return { ...result, cache: 'miss' };
    }
  };
}
