// @oiksys/ui · the Vite template of a React module.
//
//     // vite.config.ts
//     import tailwindcss from "@tailwindcss/vite";
//     import { defineConfig } from "vite";
//     import { oiksysUi } from "<path to>/devkit/ui/vite.mjs";
//     export default defineConfig({ plugins: [tailwindcss(), oiksysUi({ base: "/anuncios/" })] });
//
// It only uses Node modules: the module brings what belongs to Vite or Tailwind, from its own node_modules.
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The folder of this UI kit, also inside a module's image (copied into its build context). */
export const UI_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(UI_DIR, "src");

// Radix Select paints an inline <style> to hide its list's scroll bar: the CSP rejects it. The build removes it and its
// rules go in tokens.css. If Radix changes that code, the build stops instead of breaking the CSP.
const RADIX_SELECT = /[\\/]@radix-ui[\\/]react-select[\\/]dist[\\/]index\.mjs$/;
const RADIX_SELECT_STYLE =
  /\/\* @__PURE__ \*\/ jsx\(\s*"style",\s*\{\s*dangerouslySetInnerHTML: \{\s*__html: `\[data-radix-select-viewport\][^`]*`\s*\},\s*nonce\s*\}\s*\),/;

const isBare = (id) => !/^(?:[./\0]|[a-zA-Z]:|node:|virtual:|@oiksys\/ui(?:\/|$))/.test(id);

/**
 * @param {{ base: string }} options  `base`: the path of the interface behind the proxy, with a final slash:
 * "/anuncios/" or, if it lives with another interface of the module, "/anuncios/app/". The module sets the output
 * folder with build.outDir.
 * @returns {import("vite").Plugin}
 */
export function oiksysUi({ base }) {
  if (!/^(?:\/[a-z0-9-]+)+\/$/.test(base ?? "")) throw new Error(`oiksysUi: base has to be "/<module>/…/" (got ${JSON.stringify(base)})`);
  let root = process.cwd();
  return {
    name: "oiksys-ui",
    enforce: "pre",
    config: (userConfig) => ({
      base,
      resolve: {
        alias: [
          { find: /^@oiksys\/ui$/, replacement: path.join(SRC, "index.ts") },
          { find: /^@oiksys\/ui\/(.*)$/, replacement: `${SRC}/$1` },
          // react-remove-scroll (Dialog, Select, menus) adds a <style> the shell's CSP rejects.
          { find: /^react-style-singleton$/, replacement: path.join(SRC, "csp", "react-style-singleton.ts") },
        ],
        dedupe: ["react", "react-dom"],
      },
      esbuild: { jsx: "automatic" },
      // Setting the list removes Vite's default one (the project's root): both go in, the module and this UI kit.
      server: { fs: { allow: [path.resolve(userConfig.root ?? process.cwd()), UI_DIR] } },
      build: {
        // CSP: img-src admits data:, but font-src does not. Every asset comes out as a file with a hash.
        assetsInlineLimit: 0,
        // No modulepreload polyfill: Chromium, Firefox and Safari have it; this way there is nothing to patch.
        modulePreload: { polyfill: false },
        sourcemap: false,
        manifest: true,
        rollupOptions: {
          // Radix marks its files with "use client" (from React Server Components): here it means nothing.
          onwarn(warning, warn) {
            if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
          },
        },
      },
    }),
    configResolved(config) {
      root = config.root;
    },
    transform(code, id) {
      if (!RADIX_SELECT.test(id.split("?")[0])) return null;
      if (!RADIX_SELECT_STYLE.test(code)) this.error("oiksysUi: the inline <style> of @radix-ui/react-select is not where it was; check vite.mjs and tokens.css");
      return { code: code.replace(RADIX_SELECT_STYLE, "null,"), map: null };
    },
    // Imports without a path in this UI kit's code (react, radix-ui, clsx…) are resolved from the module's
    // node_modules, as if the module had written them: a single React and the versions of its lockfile.
    async resolveId(id, importer, options) {
      if (!importer || !isBare(id)) return null;
      const from = importer.split("?")[0];
      if (!from.startsWith(UI_DIR + path.sep) || from.includes(`${path.sep}node_modules${path.sep}`)) return null;
      return this.resolve(id, path.join(root, "index.html"), { ...options, skipSelf: true });
    },
  };
}
