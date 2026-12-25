import { build } from "vite"; import tailwind from "@tailwindcss/vite"; import { gzipSync } from "node:zlib"; import { readdirSync, readFileSync, rmSync } from "node:fs"; import { oiksysUi } from "/srv/work/render/ui/vite.mjs";
import { format } from "prettier";
const preact = [[/^react-dom\/client$/, "preact/compat/client"], [/^react-dom$/, "preact/compat"], [/^react\/jsx-runtime$/, "preact/jsx-runtime"], [/^react$/, "preact/compat"]];
for (const [name, entry, alias] of [["native", "native.js"], ["kit", "kit.jsx"], ["kit-preact", "kit.jsx", preact]]) {
  const out = `/srv/work/render/dist-tray/${name}`; rmSync(out, { recursive: true, force: true });
  const plugins = name === "native" ? [] : [tailwind(), oiksysUi({ base: `/probe/${name}/` })];
  if (alias) plugins.unshift({ name: "preact-first", enforce: "pre", async resolveId(id, imp, o) { for (const [f, to] of alias) if (f.test(id)) return this.resolve(to, "/srv/work/render/index.html", { ...o, skipSelf: true }); return null; } });
  await build({ root: "/srv/work/render", logLevel: "warn", configFile: false, base: `/probe/${name}/`, plugins, esbuild: { jsx: "automatic" }, build: { outDir: out, target: "es2022", modulePreload: { polyfill: false }, assetsInlineLimit: 0, rollupOptions: { input: `/srv/work/render/tray/${entry}`, output: { entryFileNames: "app.js", assetFileNames: "app[extname]" }, onwarn(w, f) { if (w.code !== "MODULE_LEVEL_DIRECTIVE") f(w); } } } });
  console.log(name, readdirSync(out).filter(f => /\.(js|css)$/.test(f)).map(f => `${f} gzip ${gzipSync(readFileSync(`${out}/${f}`), { level: 9 }).length}`).join(" · "));
}
for (const f of ["native.js", "menu.js", "kit.jsx"]) { const s = await format(readFileSync(`/srv/work/render/tray/${f}`, "utf8"), { parser: "babel", printWidth: 120 }); const code = s.split("\n").filter(l => l.trim() && !/^\s*\/\//.test(l)); console.log(f, code.length, "lines of code, same formatter,", code.join("\n").length, "characters"); }
