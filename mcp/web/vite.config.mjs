import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { oiksysUi } from '../../devkit/ui/vite.mjs';

export default defineConfig({
  plugins: [tailwindcss(), oiksysUi({ base: '/oauth/connect/' })],
  build: { outDir: 'dist', emptyOutDir: true },
});
