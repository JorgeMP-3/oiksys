// The build of the screens drawn with the kit: each one is a module of the frame (/_frame/v1/app/<screen>.js), with one
// shared part. src/build.mjs runs it and puts the result beside the rest of the frame.
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { oiksysUi } from "../devkit/ui/vite.mjs";
import ICONS from "../src/work-icons.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

// The icons are the frame's own (src/work-icons.mjs, which reads the installation): only their shapes go to the browser.
const icons = { name: "ok-icons", resolveId: (id) => (id === "ok:icons" ? "\0ok:icons" : null), load: (id) => (id === "\0ok:icons" ? `export default ${JSON.stringify(ICONS)}` : null) };

export default {
  root: here("."), logLevel: "warn", publicDir: false,
  // The addresses are relative: the frame serves them, and the build gives each one the hash of its content.
  plugins: [tailwindcss(), oiksysUi({ base: "/app/" }), { name: "relative", enforce: "post", config: () => ({ base: "./" }) }, icons],
  build: {
    outDir: here("dist"), emptyOutDir: true, target: "es2022", cssCodeSplit: false, manifest: false, reportCompressedSize: false,
    rollupOptions: {
      input: { home: here("home.jsx"), clients: here("clients.jsx") }, preserveEntrySignatures: "strict",
      output: { entryFileNames: "[name].js", chunkFileNames: "[name].js", assetFileNames: "kit[extname]", manualChunks: (id) => (/node_modules|devkit[\\/]ui|interface[\\/](?:controls|parts|dates)|_frame[\\/]v1[\\/](?:es-work|work-actions)/.test(id) ? "kit" : undefined) },
    },
  },
};
