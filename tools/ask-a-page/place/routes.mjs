// What this place adds to the simulator: the list of pages, one that is not here yet, the letters and the packages.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { KIT, PAGES, VENDOR, folderOf, stateOf } from "./paths.mjs";
import { FONTS, listPage, missingPage, troublePage } from "./list.mjs";

// What the frame of a page loads is asked for without an origin, as in OikSys.
const { fileHeaders } = await import(pathToFileURL(path.join(KIT, "simulator/page.mjs")).href);
const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png" };
const CSP = "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** `ready` is a promise: until the pages are there after a start, whoever asks waits a moment instead of reading that they are not. */
export function dress(sim, ready, door) {
  let waiting = Boolean(ready);
  ready?.then(() => { waiting = false; });
  const styles = readFileSync(path.join(KIT, "simulator/shell/base.css"), "utf8") + FONTS;
  const [simulator] = sim.server.listeners("request");
  sim.server.removeAllListeners("request");
  sim.server.on("request", async (req, res) => {
    const html = (status, text) => res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": CSP }).end(text);
    const file = (from) => existsSync(from) ? res.writeHead(200, { ...fileHeaders, "content-type": TYPES[path.extname(from)] ?? "application/octet-stream", "cache-control": "max-age=31536000, immutable" }).end(readFileSync(from)) : res.writeHead(404).end();
    try {
      const { pathname } = new URL(req.url, "http://place");
      if (door && pathname === "/mcp") return door(req, res);
      if (pathname === "/salud") return res.writeHead(waiting ? 503 : 200).end();
      if (waiting && !pathname.startsWith("/internal/")) await ready;
      if (pathname === "/") return html(200, listPage());
      // As in OikSys, the base of a page also brings the letters.
      if (pathname === "/styles.css") return res.writeHead(200, { "content-type": TYPES[".css"], "cache-control": "no-cache" }).end(styles);
      const font = pathname.match(/^\/_frame\/v1\/fonts\/([a-z0-9.-]+\.woff2)$/), vendor = pathname.match(/^\/m\/[a-z0-9-]+\/_vendor\/([0-9a-f]{12})\/([A-Za-z0-9_-]+\.js)$/), picture = pathname.match(/^\/_place\/([a-z0-9-]+)\/(\d+)\.png$/);
      if (font) return file(path.join(import.meta.dirname, "fonts", font[1]));
      if (vendor) return file(path.join(VENDOR, vendor[1], vendor[2]));
      if (picture) return file(path.join(PAGES, picture[1], picture[2], "pictures", "list.png"));
      // The simulator's own page is for whoever makes pages, not for whoever tries one.
      if (pathname === "/_sim/" || pathname === "/_sim") return res.writeHead(302, { location: "/" }).end();
      const page = pathname.match(/^\/m\/([^/]*)\/?$/);
      if (page && !sim.mounted().some((one) => one.manifest.nombre === page[1])) return html(404, missingPage());
      // A tab that is open while the version changes still finds the files of its own.
      const asset = pathname.match(/^\/m\/([a-z0-9-]+)\/(assets\/[A-Za-z0-9._-]+)$/);
      if (asset && !sim.mounted().some((one) => one.manifest.nombre === asset[1] && existsSync(path.join(one.dir, "dist", asset[2])))) {
        const version = stateOf(asset[1])?.shown.toReversed().find((one) => existsSync(path.join(folderOf(asset[1], one), "dist", asset[2])));
        if (version) return file(path.join(folderOf(asset[1], version), "dist", asset[2]));
      }
      simulator(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) html(500, troublePage()); else res.destroy();
    }
  });
}
