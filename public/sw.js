// Service worker de la app instalada (#144). Solo guarda el shell estático con huella: los ficheros
// que el build enlaza con ?v=<hash> y que el servidor marca como públicos. Nunca /api/, /auth/,
// /issues/, ni HTML, ni nada privado: eso siempre va a la red. Al salir de la sesión, se vacía.
const CACHE = "estatico-v2", MAX = 150;
const base = new URL(self.registration.scope).pathname;

function hashed(request) {
  if (request.method !== "GET" || request.mode === "navigate" || request.destination === "document") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(base)) return false;
  if (/^(?:api|auth|issues)(?:\/|$)/.test(url.pathname.slice(base.length))) return false;
  return /^\?v=[0-9a-f]{16}$/.test(url.search);
}

async function fromCache(request) {
  const cache = await caches.open(CACHE), hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  // Solo lo que el servidor declara público y sin variar por persona.
  const control = response.headers.get("cache-control") ?? "";
  if (response.ok && response.type === "basic" && /\bpublic\b/.test(control) && /\bimmutable\b/.test(control)
      && !/\b(?:private|no-store)\b/.test(control)
      && !response.headers.has("set-cookie") && !/^text\/html\b/.test(response.headers.get("content-type") ?? "")) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX))) await cache.delete(old);
  }
  return response;
}

const empty = async () => { for (const name of await caches.keys()) await caches.delete(name); };

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method === "POST" && new URL(request.url).pathname === "/auth/logout") { event.waitUntil(empty()); return; }
  if (hashed(request)) event.respondWith(fromCache(request));
});
// Una página puede pedir que se vacíe (por ejemplo, al ver que la sesión ya no vale).
self.addEventListener("message", event => { if (event.data === "vaciar") event.waitUntil(empty()); });
