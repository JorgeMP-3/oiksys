export const CSP_INFORMES = "; report-uri /api/bff/v1/csp-informes; report-to csp";
export const REPORTING_ENDPOINTS = 'csp="/api/bff/v1/csp-informes"';

// Local preview of the same artifact and CSP used by Plane's Caddy.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeBasePath } from "./build.mjs";
import { ASSET_VERSION_LENGTH } from "./asset-hash.mjs";
import { POR_DEFECTO, carpeta } from "./marca.mjs";
import { INSTALLATION } from "./installation.mjs";

const defaultDist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
// A single range of bytes (bytes=a-b, a- or -n), as a <video> asks for it to jump to a chapter.
export function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : { invalid: true };
}

// The deployed dist is immutable: keep each public body's hash and bytes together at startup.
export function publicAssets(dist) {
  // The BFF looks assets up by their real path, so a dist reached through a link (/tmp on a Mac) is resolved first.
  const root = realpathSync(resolve(dist)), assets = new Map();
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name), path = relative(root, file);
      if (path === 'api' || path.startsWith('api/')) continue;
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && (/\.(?:css|js|svg|webp|png|woff2|mp4|vtt)$/.test(file)
          || path.startsWith('guias/') && extname(file) === '.json')) {
        const data = readFileSync(file), hash = createHash('sha256').update(data).digest('hex');
        const fingerprint = /(?:^|[.-])([0-9a-f]{10,64})(?=\.)/.exec(basename(file))?.[1];
        const revalidate = /\.(?:js|css)$/.test(file);
        // The version is derived from the very bytes kept above, never from a second read of the file.
        const assetVersion = revalidate || FRAME_FONT.test('/' + path) ? hash.slice(0, ASSET_VERSION_LENGTH) : undefined;
        assets.set(file, { data, etag: `"${hash}"`, assetVersion, cache: fingerprint && hash.startsWith(fingerprint)
          ? 'public, max-age=31536000, immutable' : revalidate ? 'public, no-cache' : 'public, max-age=3600, must-revalidate' });
      }
    }
  }
  walk(root);
  return assets;
}

// Frame fonts use the same byte-verified query as scripts and stylesheets.
const FRAME_FONT = /^\/_frame\/v1\/fonts\/[^/]+\.woff2$/;

export async function staticResponse(req, res, data, type, asset) {
  if (!['GET', 'HEAD'].includes(req.method)) asset = undefined;
  const url = new URL(req.url, 'http://localhost');
  const values = url.searchParams.getAll('v');
  const rawVersion = /(?:^|&)v=([a-f0-9]+)(?:&|$)/.exec(url.search.slice(1))?.[1];
  const supportedVersion = rawVersion?.length === 10 || rawVersion?.length === ASSET_VERSION_LENGTH;
  const immutable = asset?.assetVersion && supportedVersion && values.length === 1
    && rawVersion === values[0] && asset.assetVersion.startsWith(rawVersion);
  const visibility = asset?.cache?.startsWith("private,") ? "private" : "public";
  let cache = asset?.cache ?? 'private, no-store';
  // An old worker can still store a public response under a ten-digit key.
  if (asset?.assetVersion && supportedVersion && url.search === `?v=${rawVersion}` && !immutable) cache = 'private, no-store';
  if (immutable) cache = `${visibility}, max-age=31536000, immutable`;
  res.setHeader('Cache-Control', cache);
  res.setHeader('Content-Type', type);
  res.setHeader('Accept-Ranges', 'bytes');
  if (asset) {
    res.setHeader('ETag', asset.etag);
    if (req.headers['if-none-match']?.split(',').some(tag => tag.trim() === '*'
        || tag.trim().replace(/^W\//, '') === asset.etag)) return res.writeHead(304).end();
  }
  const ifRange = req.headers['if-range'];
  const range = req.method === 'GET' && (!ifRange || ifRange === asset?.etag) ? byteRange(req.headers.range, data.length) : null;
  if (range?.invalid) return res.writeHead(416, { 'cache-control': 'private, no-store', 'content-range': `bytes */${data.length}` }).end();
  if (range) {
    res.writeHead(206, { 'content-range': `bytes ${range.start}-${range.end}/${data.length}`, 'content-length': range.end - range.start + 1 });
    return res.end(data.subarray(range.start, range.end + 1));
  }
  res.writeHead(200, { 'content-length': data.length });
  return res.end(req.method === 'HEAD' ? undefined : data);
}

export const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-src " + (INSTALLATION.vista ?? "'none'") + "; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" + CSP_INFORMES;
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8", ".mp4": "video/mp4", ".vtt": "text/vtt; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

export function createPortalServer({ dist = defaultDist, basePath = process.env.PORTAL_BASE_PATH ?? "/" } = {}) {
  const base = normalizeBasePath(basePath), assets = publicAssets(dist), realDist = realpathSync(resolve(dist));
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("Reporting-Endpoints", REPORTING_ENDPOINTS);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    let path;
    try { path = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
    catch { return res.writeHead(400).end(); }
    if (base !== "/" && path === base.slice(0, -1)) return res.writeHead(302, { location: base }).end();
    if (!path.startsWith(base)) return res.writeHead(404).end();
    let file = join(dist, normalize(path.slice(base.length)));
    if (file !== dist && !file.startsWith(dist + sep)) return res.writeHead(403).end();
    try {
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      const asset = assets.get(join(realDist, relative(resolve(dist), resolve(file))));
      return staticResponse(req, res, asset?.data ?? await readFile(file), types[extname(file)] ?? "application/octet-stream", asset);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("No encontrado");
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 4321);
  const base = normalizeBasePath(process.env.PORTAL_BASE_PATH ?? "/");
  // With the two outputs of buildAll, that of the name asked for (oiksys#10): PORTAL_MARCA=Nexo to see the other.
  const branded = join(defaultDist, carpeta(process.env.PORTAL_MARCA ?? POR_DEFECTO));
  const dist = existsSync(branded) ? branded : defaultDist;
  createPortalServer({ dist, basePath: base }).listen(port, "127.0.0.1", () => console.log(`Portal en http://localhost:${port}${base} (${dist})`));
}
