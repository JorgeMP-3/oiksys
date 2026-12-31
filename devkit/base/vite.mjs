// Written by the kit (./devkit preparar): do not edit by hand. The Vite configuration every tool shares: the manifest's
// base /m/<name>/, @oiksys/ui, @oiksys/client, the build in dist/ and, in `pnpm dev`, the OikSys simulator behind the
// same routes as in OikSys, and the tool in the same frame.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { oiksysUi } from "./ui/vite.mjs";
import es from "./es.mjs";

const OIKSYS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(OIKSYS);
// herramientas/<name>/ inside the kit, or a folder next to devkit/ (example/): the same search as testing.mjs.
const DEVKIT = process.env.OIKSYS_DEVKIT
  ?? [path.resolve(ROOT, "..", ".."), path.resolve(ROOT, "..", "devkit")].find((dir) => existsSync(path.join(dir, "simulator", "server.mjs")))
  ?? path.resolve(ROOT, "..", "..");
const SIMULATOR_ROUTES = ["/api", "/auth", "/herramientas", "/_frame", "/_shell", "/_sim", "/__bloques", "/styles.css", "/nexo-ui.css", "/manifest.webmanifest"];
// What a page asks for from its frame, that has no origin: the public files of those routes. Never what only the page around may.
const TO_FRAME = /^\/(?:_shell\/|_frame\/v1\/fonts\/|herramientas\/|styles\.css$|nexo-ui\.css$|manifest\.webmanifest$)/;
// Vite loads the page again after a change. The frame may not: it asks the page around (simulator/page.js).
const RELOAD = "virtual:oiksys-reload";

export function tool({ simulatorPort = Number(process.env.OIKSYS_SIM_PUERTO ?? 4810) } = {}) {
  const readManifest = () => JSON.parse(readFileSync(path.join(ROOT, "oiksys-modulo.json"), "utf8")), manifest = readManifest();
  if (!/^\/m\/[a-z0-9-]+\/$/.test(manifest.ruta)) throw new Error(es.route);
  const real = process.env.OIKSYS_REAL === '1' && !process.env.VITEST;
  const simulatorUrl = `http://127.0.0.1:${simulatorPort}`;
  const nonce = randomBytes(16).toString("base64"); // Vite writes the styles in the page while it is developed: they carry this
  let frame = null;
  return [
    oiksysUi({ base: manifest.ruta }),
    {
      name: "oiksys-tool",
      config: (_config, { command }) => {
        const unpublished = existsSync(path.join(ROOT, ".oiksys-dev-unpublished"));
        if (unpublished && command !== "serve") throw new Error(es.unpublishedBuild);
        if (unpublished) console.warn(es.unpublished);
        return {
        ...(command === "serve" && !process.env.VITEST ? { html: { cspNonce: nonce } } : {}),
        define: { __OIKSYS_SIM_UNPUBLISHED__: JSON.stringify(unpublished && command === "serve") },
        resolve: { alias: [{ find: /^@oiksys\/client$/, replacement: path.join(OIKSYS, "client", "index.ts") }] },
        build: { outDir: path.join(ROOT, "dist"), emptyOutDir: true,
          ...(manifest.bloques?.length ? { rollupOptions: { input: [path.join(ROOT, "index.html"), ...manifest.bloques.map(b => {
            if (typeof b.documento !== "string" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..")) throw new Error(es.blockDocument(b.documento));
            return path.join(ROOT, b.documento);
          })] } } : {}) },
        server: { host: '127.0.0.1', cors: { origin: 'null' }, proxy: Object.fromEntries(SIMULATOR_ROUTES.map((r) => [r, { target: simulatorUrl }])) },
      };
      },
      // The bar is in the page around the tool, and the browser does not let the frame load that file.
      transformIndexHtml: { order: "pre", handler: (html) => html.replace(/[ \t]*<script\b[^>]*\ssrc="\/_shell\/v1\/shell\.js"[^>]*><\/script>\r?\n?/g, "") },
      resolveId: (id) => (id === RELOAD ? RELOAD : null),
      load: (id) => (id === RELOAD ? 'import.meta.hot?.on("vite:beforeFullReload", () => parent.postMessage("oiksys-sim:reload", "*"));' : null),
      async configureServer(server) {
        if (process.env.VITEST) return; // the tests start their own (testing.mjs)
        frame = await import(pathToFileURL(path.join(DEVKIT, "simulator", "page.mjs")).href);
        const documents = new Set(["index.html", ...(manifest.bloques ?? []).map(b => b.documento)].map(d => `${manifest.ruta}${d}`));
        server.middlewares?.use((req, res, next) => {
          const origin = `http://${req.headers.host}`, at = req.url?.split("?")[0];
          const answer = ({ body, headers }) => { res.writeHead(200, headers); res.end(body); };
          // The manifest is read each time: what is added to it while the page is written counts when it is loaded again.
          if (at === manifest.ruta) return answer(frame.pageAround(readManifest(), { origin, unpublished: existsSync(path.join(ROOT, ".oiksys-dev-unpublished")) }));
          if (at === `${manifest.ruta}${frame.PAPER}`) return answer(frame.paperOf(manifest, origin));
          if (documents.has(at)) {
            if (!frame.toFrame(req)) { res.writeHead(404).end(); return; }
            for (const [header, value] of Object.entries(frame.documentHeaders(manifest, { origin, development: { nonce } }))) res.setHeader(header, value);
          }
          next();
        });
        if (real) {
          const { startReal, localRequest, personalToken } = await import(pathToFileURL(path.join(DEVKIT, 'simulator', 'real.mjs')).href);
          server.config.server.host = '127.0.0.1';
          const port = () => server.httpServer?.address()?.port;
          server.middlewares.use((req, res, next) => {
            // The frame of the tool has no origin of its own. It gets its code, and never what is read with the token.
            const at = req.url?.split("?")[0] ?? "", ofFrame = req.headers.origin === "null" && (at.startsWith(manifest.ruta) || TO_FRAME.test(at));
            if (localRequest(ofFrame ? { headers: { host: req.headers.host } } : req, port())) return next();
            res.writeHead(403).end();
          });
          const broker = await startReal({ port: simulatorPort, interfacePort: port, manifest, token: await personalToken() });
          server.httpServer?.once('close', () => { void broker.close(); });
          console.log(es.realData);
          return;
        }
        const { start } = await import(pathToFileURL(path.join(DEVKIT, "simulator", "server.mjs")).href);
        try {
          await start({ port: simulatorPort, tools: [ROOT] });
          console.log(es.simulator(simulatorUrl));
        } catch (e) {
          if (e?.code !== "EADDRINUSE") throw e;
          if (manifest.tipo === "modulo-completo") throw new Error(es.portBusy(simulatorPort));
          console.log(es.sameSimulator(simulatorUrl));
        }
        server.httpServer?.once("listening", () => {
          const { port } = server.httpServer.address();
          console.log(es.tool(`http://127.0.0.1:${port}${manifest.ruta}`));
        });
      },
    },
    {
      // The scripts of the frame, before any other: after every other plugin, at the start of the page.
      name: "oiksys-frame",
      transformIndexHtml: { order: "post", handler: () => frame && !process.env.VITEST ? [
        ...frame.FIRST_SCRIPTS.map((src) => ({ tag: "script", attrs: { src }, injectTo: "head-prepend" })),
        { tag: "script", attrs: { type: "module", src: `${manifest.ruta}@id/${RELOAD}` }, injectTo: "head" },
      ] : [] },
    },
  ];
}
