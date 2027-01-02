import { createServer } from "node:http";
import { once } from "node:events";
import { make, cases } from "./build.mjs";
import { words } from "./es.mjs";
import { directories } from "./directories.es.mjs";

const documentPolicy = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; " +
  "style-src-attr 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
const workerPolicy = "default-src 'none'; script-src 'wasm-unsafe-eval'";
function page(program, clients, direct) {
  // The trusted script reads inert JSON. Neither source nor data is executable HTML.
  const input = JSON.stringify({ program, clients }).replaceAll("<", "\\u003c");
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>${words.title}</title>
    <link rel="stylesheet" href="/host.css"><body class="ox"><main id="root"></main>
    <script type="application/json" id="input">${input}</script>
    <script src="/${direct ? "direct" : "host"}.js"></script></body></html>`;
}

export async function serve(fixtures) {
  const { programs, assets } = await make(Boolean(fixtures));
  const pages = new Map();
  for (const [name, program] of programs) {
    for (const [person, clients] of Object.entries(directories)) pages.set("/" + person + "/" + name, page(program, clients));
  }
  pages.set("/", pages.get("/bea/" + cases[0]));
  if (fixtures) {
    pages.set("/direct", page(undefined, directories.bea, true));
    for (const [id, program] of fixtures) pages.set("/check/" + id, page(program, directories.bea));
  }
  const server = createServer((request, response) => {
    const path = request.url;
    const body = pages.get(path) ?? assets.get(path);
    response.writeHead(body ? 200 : 404, {
      "Cache-Control": "no-store",
      "Content-Type": (pages.has(path) ? "text/html" : path.endsWith(".css") ? "text/css" : "text/javascript") + "; charset=utf-8",
      "Content-Security-Policy": path === "/worker.js" ? workerPolicy : documentPolicy,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    response.end(body);
  });
  server.listen(4387, "127.0.0.1");
  await once(server, "listening");
  return server;
}
if (import.meta.main) {
  await serve();
  console.log("Trial on http://127.0.0.1:4387/");
}
