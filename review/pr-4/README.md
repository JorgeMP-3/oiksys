# Probes of the review of pull request 4

Throwaway scripts used on 2026-12-25 to repeat the measurements of `docs/interface-foundation.md` at `0234114`, and to add the ones it lacks. **This branch is not for merging.** Data is invented.

They run in a container: the repository, built, in `/srv/oiksys` (`PORT=5393 pnpm start`), these files in `/srv/probe`, and `render/` and `tray/` in `/srv/work/render`. `render/setup.sh` installs the pinned packages there, plus `preact` 11.3.0 and `prettier` 3.6.2.

| File | What it answers |
|---|---|
| `loads.mjs`, `nav.mjs`, `fetches.mjs` | The cold loads, the walk Inicio → client → back, the row moved to the first screen and the repeated reads. All equal to the document |
| `render/build.mjs`, `render-check.mjs` | The filter and dialog in native code, lit-html, React, Preact and the kit: weight, and use in Chromium and WebKit under the portal's CSP |
| `feel.mjs` | From a click in the menu until the page paints, until the menu is back and until the content is complete. Seven times each, with everything cached |
| `stable.mjs`, `film2.mjs` | The same change of page with a view transition, and with the menu kept in the tab |
| `adapter2.mjs` | The kit's button on the frame with the mapping that already exists in `src/frame-first-paint.css` |
| `tray/`, `tray-check.mjs`, `preact-menu.mjs` | One list with a panel, a menu, «Hecho» and «Deshacer», written natively and with the kit: lines, weight and the same eleven checks |

Limits: one machine shared with other agents' tests, so the times compare variants and are not those of a real installation. No physical iPhone. The tray is small and both versions were written by the reviewer.
