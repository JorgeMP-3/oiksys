// Builds each widget of WIDGETS separately into dist-widgets/, one self-contained HTML for each.
import { rm } from 'node:fs/promises';
import { build } from 'vite';
import { WIDGETS } from './vite.widgets.config.mjs';

await rm('dist-widgets', { recursive: true, force: true });
for (const nombre of Object.keys(WIDGETS)) await build({ configFile: 'vite.widgets.config.mjs', mode: nombre });
