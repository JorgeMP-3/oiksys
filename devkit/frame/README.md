# The frame of a tool

The scripts of the frame that every tool runs in, as the portal serves them at `/herramientas/`. The simulator serves this
copy, so a page is tried in the frame that it is published in. What the frame lets through and what it refuses is in
[`../AGENTS.md`](../AGENTS.md).

Do not edit them here: they are copied from `public/herramientas/` with `node devkit/scripts/frame.mjs`, and a test compares
them. Their policy is in [`../modules/box.mjs`](../modules/box.mjs), which the portal and the simulator both read.

This folder is AGPL-3.0-only ([`LICENSE`](LICENSE)), like the portal. The rest of the kit is Apache-2.0.
