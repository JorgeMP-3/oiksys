import { build } from "vite"; import tailwind from "@tailwindcss/vite"; import { gzipSync } from "node:zlib"; import { readdirSync, readFileSync, rmSync } from "node:fs";
import { oiksysUi } from "/srv/work/render/ui/vite.mjs";
const preact = [{ find: /^react-dom\/client$/, replacement: "preact/compat/client" }, { find: /^react-dom$/, replacement: "preact/compat" }, { find: /^react\/jsx-runtime$/, replacement: "preact/jsx-runtime" }, { find: /^react$/, replacement: "preact/compat" }];
const cases = { native: ["native.js"], lit: ["lit.js"], react: ["react.jsx"], preact: ["react.jsx", preact], kit: ["kit.jsx"], "kit-preact": ["kit.jsx", preact] };
for (const [name, [entry, alias]] of Object.entries(cases)) {
  const out = `/srv/work/render/dist/${name}`; rmSync(out, { recursive: true, force: true });
  const kit = name.startsWith("kit");
  const plugins = kit ? [tailwind(), oiksysUi({ base: `/probe/${name}/` })] : [];
  // the alias of Preact goes first: the kit's own plugin resolves bare names from the project
  if (alias) plugins.unshift({ name: "preact-first", enforce: "pre", async resolveId(id, imp, o) { for (const a of alias) if (a.find.test(id)) return this.resolve(a.replacement, "/srv/work/render/index.html", { ...o, skipSelf: true }); return null; } });
  await build({ root: "/srv/work/render", logLevel: "warn", configFile: false, base: `/probe/${name}/`, plugins, esbuild: { jsx: "automatic" },
    build: { outDir: out, emptyOutDir: true, target: "es2022", modulePreload: { polyfill: false }, assetsInlineLimit: 0, rollupOptions: { input: `/srv/work/render/src/${entry}`, output: { entryFileNames: "app.js", assetFileNames: "app[extname]" }, onwarn(w, f) { if (w.code !== "MODULE_LEVEL_DIRECTIVE") f(w); } } } });
  const sizes = readdirSync(out).filter(f => /\.(js|css)$/.test(f)).map(f => { const d = readFileSync(`${out}/${f}`); return `${f} ${d.length} / gzip ${gzipSync(d, { level: 9 }).length}`; });
  console.log(name.padEnd(11), sizes.join(" · "));
}
