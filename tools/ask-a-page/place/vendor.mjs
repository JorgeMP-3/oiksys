// The packages that every page brings (React, Radix, the icons), put together once and served apart. Building a page goes
// over some 2,000 files of theirs each time, and somebody is waiting in front of the screen: this way it only goes over
// the page. Each set has a name of its own, because a version that was shown goes on asking for the one it was built with.
//     node vendor.mjs <folder of a page with its packages>
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { KIT, VENDOR } from "./paths.mjs";

const IDS = ["react", "react/jsx-runtime", "react/jsx-dev-runtime", "react-dom", "react-dom/client", "radix-ui", "lucide-react", "clsx", "tailwind-merge"];
const fileOf = (id) => id.replaceAll("/", "_") + ".js";
/** The name of the set that a page needs, by its lockfile and by what the kit corrects in them. */
function setOf(folder) {
  const { dependencies } = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8"));
  return createHash("sha256").update(JSON.stringify(IDS.map((id) => dependencies[id]))).update(readFileSync(path.join(KIT, "ui/vite.mjs"))).update(readFileSync(import.meta.filename)).digest("hex").slice(0, 12);
}

/** For Vite: the packages come from here, if there is a set of exactly these versions. Without it, it builds them all.
 * Their address is in the folder of the page, the only one that its frame lets it load code from. */
export function vendored(folder) {
  const set = setOf(folder), { nombre: name } = JSON.parse(readFileSync(path.join(folder, "oiksys-modulo.json"), "utf8"));
  if (!existsSync(path.join(VENDOR, set))) return [];
  return [{ name: "vendored", enforce: "pre", resolveId: (id) => (IDS.includes(id) ? { id: `/m/${name}/_vendor/${set}/${fileOf(id)}`, external: "absolute" } : null) }];
}

if (process.argv[1] === import.meta.filename) {
  const page = path.resolve(process.argv[2]), require = createRequire(path.join(page, "package.json"));
  const vite = createRequire(require.resolve("vite"));
  const esbuild = vite("esbuild");
  const { oiksysUi } = await import(pathToFileURL(path.join(KIT, "ui/vite.mjs")).href);
  const ui = oiksysUi({ base: "/m/" });
  const set = path.join(VENDOR, setOf(page)), temp = `${set}.${process.pid}`;
  if (existsSync(set)) process.exit(0);
  rmSync(temp, { recursive: true, force: true });
  mkdirSync(temp, { recursive: true });
  process.env.NODE_ENV = "development";
  // Some are not written as modules, and `export *` says nothing of those: their names are read and written one by one.
  const entries = Object.fromEntries(IDS.map((id) => {
    const names = Object.keys(require(id)).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default");
    return [id, `export { ${[...names, ...(/^(react|clsx)/.test(id) ? ["default"] : [])].join(", ")} } from ${JSON.stringify(id)};`];
  }));
  await esbuild.build({
    entryPoints: IDS.map((id) => ({ in: `entry:${id}`, out: fileOf(id).slice(0, -3) })), outdir: temp, bundle: true, minify: true, splitting: true, format: "esm", target: "es2022",
    define: { "process.env.NODE_ENV": '"development"' }, legalComments: "none", logLevel: "warning",
    plugins: [{
      name: "page",
      setup(build) {
        build.onResolve({ filter: /^entry:/ }, ({ path: id }) => ({ path: id.slice(6), namespace: "entry" }));
        build.onLoad({ filter: /.*/, namespace: "entry" }, ({ path: id }) => ({ contents: entries[id], resolveDir: page }));
        // The same two corrections of the kit for the CSP (ui/vite.mjs).
        build.onResolve({ filter: /^react-style-singleton$/ }, () => ({ path: path.join(KIT, "ui/src/csp/react-style-singleton.ts"), namespace: "csp" }));
        build.onLoad({ filter: /.*/, namespace: "csp" }, ({ path: file }) => ({ contents: readFileSync(file, "utf8"), loader: "ts", resolveDir: page }));
        build.onLoad({ filter: /react-select[\\/]dist[\\/]index\.mjs$/ }, ({ path: file }) => {
          const result = ui.transform.call({ error: (text) => { throw new Error(text); } }, readFileSync(file, "utf8"), file);
          return { contents: result.code, loader: "js" };
        });
      },
    }],
  });
  try { renameSync(temp, set); } catch { rmSync(temp, { recursive: true, force: true }); } // another one made it meanwhile
}
