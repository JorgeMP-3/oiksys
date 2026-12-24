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
const enLinea = texto => texto.replace(/<\/(script|style)/gi, '<\\/$1');

function unSoloHtml() {
  return {
    name: 'oiksys-widget-en-linea',
    enforce: 'post',
    // @oiksys/ui asks for a manifest for modules; a widget does not need it.
    config: () => ({ build: { manifest: false } }),
    generateBundle(_, bundle) {
      for (const html of Object.values(bundle).filter(f => f.type === 'asset' && f.fileName.endsWith('.html'))) {
        let fuente = String(html.source);
        fuente = fuente.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, ruta) => {
          const chunk = bundle[ruta.startsWith(BASE) ? ruta.slice(BASE.length) : ruta];
          if (chunk?.type !== 'chunk') throw new Error(`widget: falta el script ${ruta}`);
          delete bundle[chunk.fileName];
          return `<script type="module">${enLinea(chunk.code)}</script>`;
        });
        fuente = fuente.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, ruta) => {
          const css = bundle[ruta.startsWith(BASE) ? ruta.slice(BASE.length) : ruta];
          if (css?.type !== 'asset') throw new Error(`widget: falta la hoja ${ruta}`);
          delete bundle[css.fileName];
          return `<style>${enLinea(String(css.source))}</style>`;
        });
        if (/<(script|link)[^>]+(src|href)=/i.test(fuente)) throw new Error(`widget: ${html.fileName} aún carga algo de fuera`);
        // The entry lives in widgets/; the server reads plane_mcp/widgets/<name>.html.
        delete bundle[html.fileName];
        this.emitFile({ type: 'asset', fileName: html.fileName.split('/').pop(), source: fuente });
      }
      for (const nombre of Object.keys(bundle)) if (!nombre.endsWith('.html')) delete bundle[nombre];
    },
  };
}

export default defineConfig(({ mode }) => {
  if (!Object.hasOwn(WIDGETS, mode)) throw new Error(`widget: «${mode}» no está en WIDGETS`);
  return {
    plugins: [tailwindcss(), oiksysUi({ base: BASE }), unSoloHtml()],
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
