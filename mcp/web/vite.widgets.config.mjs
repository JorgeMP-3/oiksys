// MCP Apps widgets: one HTML for each widget, with the JS and CSS inside. The host's default CSP (script-src/style-src
// 'self' 'unsafe-inline', no network) does not allow loading separate files, and nothing comes from a CDN.
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { oiksysUi } from '../../devkit/ui/vite.mjs';

const BASE = '/oiksys/widgets/';
// One widget at a time (`build-widgets.mjs` passes its name as `mode`): rollup does not admit `inlineDynamicImports`
// with several entries. A new widget is one more line here.
export const WIDGETS = {
  piezas: 'widgets/piezas.html',
  anuncios: 'widgets/anuncios.html',
  resultados: 'widgets/resultados.html',
};
const inlineText = text => text.replace(/<\/(script|style)/gi, '<\\/$1');

function singleHtml() {
  return {
    name: 'oiksys-inline-widget',
    enforce: 'post',
    // @oiksys/ui asks for a manifest for modules; a widget does not need it.
    config: () => ({ build: { manifest: false } }),
    generateBundle(_, bundle) {
      for (const html of Object.values(bundle).filter(f => f.type === 'asset' && f.fileName.endsWith('.html'))) {
        let source = String(html.source);
        source = source.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, path) => {
          const chunk = bundle[path.startsWith(BASE) ? path.slice(BASE.length) : path];
          if (chunk?.type !== 'chunk') throw new Error(`widget: missing script ${path}`);
          delete bundle[chunk.fileName];
          return `<script type="module">${inlineText(chunk.code)}</script>`;
        });
        source = source.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, path) => {
          const css = bundle[path.startsWith(BASE) ? path.slice(BASE.length) : path];
          if (css?.type !== 'asset') throw new Error(`widget: missing stylesheet ${path}`);
          delete bundle[css.fileName];
          return `<style>${inlineText(String(css.source))}</style>`;
        });
        if (/<(script|link)[^>]+(src|href)=/i.test(source)) throw new Error(`widget: ${html.fileName} still loads external resources`);
        // The entry lives in widgets/; the server reads plane_mcp/widgets/<name>.html.
        delete bundle[html.fileName];
        this.emitFile({ type: 'asset', fileName: html.fileName.split('/').pop(), source: source });
      }
      for (const name of Object.keys(bundle)) if (!name.endsWith('.html')) delete bundle[name];
    },
  };
}

export default defineConfig(({ mode }) => {
  if (!Object.hasOwn(WIDGETS, mode)) throw new Error(`widget: «${mode}» is absent from WIDGETS`);
  return {
    plugins: [tailwindcss(), oiksysUi({ base: BASE }), singleHtml()],
    build: {
      outDir: 'dist-widgets',
      emptyOutDir: false,  // build-widgets.mjs empties the folder once, before the first one
      manifest: false,
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: { input: { [mode]: WIDGETS[mode] }, output: { inlineDynamicImports: true } },
    },
  };
});
