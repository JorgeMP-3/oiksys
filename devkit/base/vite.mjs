// Written by the kit (./devkit preparar): do not edit by hand. The Vite configuration every tool shares: the manifest's
// base /m/<name>/, @oiksys/ui, @oiksys/cliente, the build in dist/ and, in `pnpm dev`, the OikSys simulator behind the
// same routes as in OikSys.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { oiksysUi } from "./ui/vite.mjs";
import es from "./es.mjs";

const OIKSYS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(OIKSYS);
// herramientas/<name>/ inside the kit, or a folder next to devkit/ (example/): the same search as pruebas.mjs.
const DEVKIT = process.env.OIKSYS_DEVKIT
  ?? [path.resolve(ROOT, "..", ".."), path.resolve(ROOT, "..", "devkit")].find((dir) => existsSync(path.join(dir, "simulator", "server.mjs")))
  ?? path.resolve(ROOT, "..", "..");
const SIMULATOR_ROUTES = ["/api", "/_shell", "/_sim", "/__bloques", "/styles.css", "/nexo-ui.css", "/manifest.webmanifest"];

export function herramienta({ puertoSimulador = Number(process.env.OIKSYS_SIM_PUERTO ?? 4810) } = {}) {
  const manifest = JSON.parse(readFileSync(path.join(ROOT, "oiksys-modulo.json"), "utf8"));
  if (!/^\/m\/[a-z0-9-]+\/$/.test(manifest.ruta)) throw new Error(es.route);
  const real = process.env.OIKSYS_REAL === '1' && !process.env.VITEST;
  const simulatorUrl = `http://127.0.0.1:${puertoSimulador}`;
  return [
    oiksysUi({ base: manifest.ruta }),
    {
      name: "oiksys-herramienta",
      config: (_config, { command }) => {
        const unpublished = existsSync(path.join(ROOT, ".oiksys-dev-unpublished"));
        if (unpublished && command !== "serve") throw new Error(es.unpublishedBuild);
        if (unpublished) console.warn(es.unpublished);
        return {
        define: { __OIKSYS_SIM_UNPUBLISHED__: JSON.stringify(unpublished && command === "serve") },
        resolve: { alias: [{ find: /^@oiksys\/cliente$/, replacement: path.join(OIKSYS, "cliente", "index.ts") }] },
        build: { outDir: path.join(ROOT, "dist"), emptyOutDir: true,
          ...(manifest.bloques?.length ? { rollupOptions: { input: [path.join(ROOT, "index.html"), ...manifest.bloques.map(b => {
            if (typeof b.documento !== "string" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..")) throw new Error(es.blockDocument(b.documento));
            return path.join(ROOT, b.documento);
          })] } } : {}) },
        server: { host: '127.0.0.1', cors: { origin: 'null' }, proxy: Object.fromEntries(SIMULATOR_ROUTES.map((r) => [r, { target: simulatorUrl }])) },
      };
      },
      // The bar that shell.js puts is for `pnpm dev`. In OikSys the tool runs in a box, the bar is in the page around it
      // and the browser does not let the box load that file: the build leaves it out.
      transformIndexHtml: { order: "pre", handler: (html, { server }) => server ? html : html.replace(/[ \t]*<script\b[^>]*\ssrc="\/_shell\/v1\/shell\.js"[^>]*><\/script>\r?\n?/g, "") },
      async configureServer(server) {
        if (process.env.VITEST) return; // the tests start their own (pruebas.mjs)
        server.middlewares?.use((req, res, next) => {
          const document = (manifest.bloques ?? []).some(b => req.url?.split("?")[0] === `${manifest.ruta}${b.documento}`);
          if (document) {
            const origin = `http://${req.headers.host}`;
            res.setHeader("Content-Security-Policy", `default-src 'none'; script-src ${origin}; style-src ${origin}; img-src ${origin} data:; font-src ${origin}; connect-src 'none'; frame-ancestors ${origin}; sandbox allow-scripts`);
          }
          next();
        });
        if (real) {
          const { startReal, localRequest, personalToken } = await import(pathToFileURL(path.join(DEVKIT, 'simulator', 'real.mjs')).href);
          server.config.server.host = '127.0.0.1';
          const port = () => server.httpServer?.address()?.port;
          server.middlewares.use((req, res, next) => {
            if (localRequest(req, port())) return next();
            res.writeHead(403).end();
          });
          const broker = await startReal({ port: puertoSimulador, interfacePort: port, manifest, token: await personalToken() });
          server.httpServer?.once('close', () => { void broker.close(); });
          console.log(es.realData);
          return;
        }
        const { start } = await import(pathToFileURL(path.join(DEVKIT, "simulator", "server.mjs")).href);
        try {
          await start({ port: puertoSimulador, tools: [ROOT] });
          console.log(es.simulator(simulatorUrl));
        } catch (e) {
          if (e?.code !== "EADDRINUSE") throw e;
          if (manifest.tipo === "modulo-completo") throw new Error(es.portBusy(puertoSimulador));
          console.log(es.sameSimulator(simulatorUrl));
        }
        server.httpServer?.once("listening", () => {
          const { port } = server.httpServer.address();
          console.log(es.tool(`http://127.0.0.1:${port}${manifest.ruta}`));
        });
      },
    },
  ];
}
