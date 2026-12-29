// Serves this folder and the portal's look, and nothing else. Reads only. `node serve.mjs [port]`, on this machine alone.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url)), look = fileURLToPath(new URL("../../public/_frame/v1/", import.meta.url));
const FILES = new Set(["index.html", "reviewer.html", "reviewer.js", "reviewer.css", "reviewer.mjs", "reviewer-words.js", "bench.mjs", "bench-texts.mjs", "usual.mjs", "opinion.mjs", "campaigns.html", "panel.js", "panel.css", "panel.mjs", "panel-words.js", "agency.mjs", "day-bars.js", "pictures.js", "page.js", "page.css", "words.js", "verdict.mjs", "figures.mjs", "chart.js", "drawings.js", "dom.js"]);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const HEADERS = { "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function find(path) {
  if (path === "/") return join(here, "index.html");
  if (path.startsWith("/_frame/v1/")) {
    const file = normalize(join(look, path.slice("/_frame/v1/".length)));
    return file.startsWith(look) && TYPES[extname(file)] ? file : null;
  }
  return FILES.has(path.slice(1)) ? join(here, path.slice(1)) : null;
}

createServer(async (req, res) => {
  const answer = (status, headers, body) => { res.writeHead(status, { ...HEADERS, ...headers }); res.end(req.method === "HEAD" ? undefined : body); };
  if (req.method !== "GET" && req.method !== "HEAD") return answer(405, {}, "");
  try {
    const file = find(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file) return answer(404, { "content-type": "text/plain" }, "Not here");
    answer(200, { "content-type": TYPES[extname(file)], "cache-control": extname(file) === ".woff2" ? "max-age=86400" : "no-cache" }, await readFile(file));
  } catch { answer(404, { "content-type": "text/plain" }, "Not here"); }
}).listen(Number(process.argv[2] ?? 4459), "127.0.0.1");
