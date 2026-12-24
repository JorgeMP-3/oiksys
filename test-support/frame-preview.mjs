// Preview of the new frame's foundation (#945): node test-support/frame-preview.mjs [port]
// Serves the sample page at / and public/ as the BFF would, under a strict same-origin CSP.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
export const CSP = "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'";

export async function page() {
  const [html, lockup] = await Promise.all([readFile(join(root, "test-support/frame-muestra/index.html"), "utf8"), readFile(join(root, "public/_frame/v1/brand/oiksys-lockup.svg"), "utf8")]);
  return html.replace("<!--lockup-->", lockup.trim());
}

export function server() {
  return createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    try {
      const body = path === "/" ? await page() : await readFile(join(root, path === "/muestra.js" ? "test-support/frame-muestra" : "public", path));
      res.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? TYPES[".html"], "Content-Security-Policy": CSP, "Cache-Control": "no-store" });
      res.end(body);
    } catch {
      res.writeHead(404).end("no");
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4392);
  server().listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
}
