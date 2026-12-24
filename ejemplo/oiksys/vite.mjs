// Written by the kit (./devkit preparar): do not edit by hand. The Vite configuration every tool shares: the manifest's
// base /m/<name>/, @oiksys/ui, @oiksys/cliente, the build in dist/ and, in `pnpm dev`, the OikSys simulator behind the
// same routes as in OikSys.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { oiksysUi } from "./ui/vite.mjs";

const OIKSYS = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.dirname(OIKSYS);
// herramientas/<nombre>/ inside the kit, or a folder next to devkit/ (ejemplo/): the same search as pruebas.mjs.
const DEVKIT = process.env.OIKSYS_DEVKIT
  ?? [path.resolve(RAIZ, "..", ".."), path.resolve(RAIZ, "..", "devkit")].find((dir) => existsSync(path.join(dir, "simulador", "servidor.mjs")))
  ?? path.resolve(RAIZ, "..", "..");
const DEL_SIMULADOR = ["/api", "/_shell", "/_sim", "/__bloques", "/styles.css", "/nexo-ui.css", "/manifest.webmanifest"];

export function herramienta({ puertoSimulador = Number(process.env.OIKSYS_SIM_PUERTO ?? 4810) } = {}) {
  const manifiesto = JSON.parse(readFileSync(path.join(RAIZ, "oiksys-modulo.json"), "utf8"));
  const real = process.env.OIKSYS_REAL === '1' && !process.env.VITEST;
  const simulador = `http://127.0.0.1:${puertoSimulador}`;
  return [
    oiksysUi({ base: manifiesto.ruta }),
    {
      name: "oiksys-herramienta",
      config: (_config, { command }) => {
        const unpublished = existsSync(path.join(RAIZ, ".oiksys-dev-unpublished"));
        if (unpublished && command !== "serve") throw new Error("Unpublished simulator mode is development-only; run devkit preparar without --no-publicadas before building");
        if (unpublished) console.warn("Simulator-only unpublished capabilities enabled; this tool cannot be published.");
        return {
        define: { __OIKSYS_SIM_UNPUBLISHED__: JSON.stringify(unpublished && command === "serve") },
        resolve: { alias: [{ find: /^@oiksys\/cliente$/, replacement: path.join(OIKSYS, "cliente", "index.ts") }] },
        build: { outDir: path.join(RAIZ, "dist"), emptyOutDir: true,
          ...(manifiesto.bloques?.length ? { rollupOptions: { input: [path.join(RAIZ, "index.html"), ...manifiesto.bloques.map(b => {
            if (typeof b.documento !== "string" || b.documento.split("/").some(x => !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(x) || x === "." || x === "..")) throw new Error("Documento de bloque inválido");
            return path.join(RAIZ, b.documento);
          })] } } : {}) },
        server: { host: '127.0.0.1', cors: { origin: 'null' }, proxy: Object.fromEntries(DEL_SIMULADOR.map((r) => [r, { target: simulador }])) },
      };
      },
      // The bar that shell.js puts is for `pnpm dev`. In OikSys the tool runs in a box, the bar is in the page around it
      // and the browser does not let the box load that file: the build leaves it out.
      transformIndexHtml: { order: "pre", handler: (html, { server }) => server ? html : html.replace(/[ \t]*<script\b[^>]*\ssrc="\/_shell\/v1\/shell\.js"[^>]*><\/script>\r?\n?/g, "") },
      async configureServer(server) {
        if (process.env.VITEST) return; // the tests start their own (pruebas.mjs)
        server.middlewares?.use((req, res, next) => {
          const document = (manifiesto.bloques ?? []).some(b => req.url?.split("?")[0] === `${manifiesto.ruta}${b.documento}`);
          if (document) {
            const origin = `http://${req.headers.host}`;
            res.setHeader("Content-Security-Policy", `default-src 'none'; script-src ${origin}; style-src ${origin}; img-src ${origin} data:; font-src ${origin}; connect-src 'none'; frame-ancestors ${origin}; sandbox allow-scripts`);
          }
          next();
        });
        if (real) {
          const { arrancarReal, localRequest, personalToken } = await import(pathToFileURL(path.join(DEVKIT, 'simulador', 'real.mjs')).href);
          server.config.server.host = '127.0.0.1';
          const port = () => server.httpServer?.address()?.port;
          server.middlewares.use((req, res, next) => {
            if (localRequest(req, port())) return next();
            res.writeHead(403).end();
          });
          const broker = await arrancarReal({ puerto: puertoSimulador, interfacePort: port, manifiesto, token: await personalToken() });
          server.httpServer?.once('close', () => { void broker.cerrar(); });
          console.log('  Datos reales: solo se leen capacidades del manifiesto con el token personal.');
          return;
        }
        const { arrancar } = await import(pathToFileURL(path.join(DEVKIT, "simulador", "servidor.mjs")).href);
        try {
          await arrancar({ puerto: puertoSimulador, herramientas: [RAIZ] });
          console.log(`  Simulador de OikSys en ${simulador}/_sim/ (personas de prueba y fallos)`);
        } catch (e) {
          if (e?.code !== "EADDRINUSE") throw e;
          if (manifiesto.tipo === "modulo-completo") throw new Error(`El puerto ${puertoSimulador} está ocupado. Detén el simulador anterior o elige otro puerto con OIKSYS_SIM_PUERTO.`);
          console.log(`  Uso el simulador que ya corre en ${simulador}`);
        }
        server.httpServer?.once("listening", () => {
          const { port } = server.httpServer.address();
          console.log(`  Tu herramienta: http://127.0.0.1:${port}${manifiesto.ruta}`);
        });
      },
    },
  ];
}
