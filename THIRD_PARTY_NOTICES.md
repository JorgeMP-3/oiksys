# Third-party notices

Work by other people that is copied into this repository. Keep these notices when you share it.

| Component | Where | Licence |
|---|---|---|
| Archivo, by the Archivo Project Authors | `public/_frame/v1/fonts/` | SIL Open Font License 1.1: [text](public/_frame/v1/fonts/archivo-LICENSE.txt) |
| JetBrains Mono, by the JetBrains Mono Project Authors | `public/_frame/v1/fonts/` | SIL Open Font License 1.1: [text](public/_frame/v1/fonts/jetbrains-mono-LICENSE.txt) |
| Helpers of the connector adapted from four projects | `mcp/plane_mcp/tools/` | MIT: [authors, versions and text](mcp/THIRD_PARTY_NOTICES.md) |
| Three pictures of Orca's interface, by Lovecast Inc. | `docs/images/interface-research/orca-*.png` | MIT: [text](docs/images/interface-research/orca-LICENSE.txt) |
| The skill `hard-bug`, adapted from `diagnosing-bugs` by Matt Pocock (`558baad`) | `.agents/skills/hard-bug/` | MIT: [text](.agents/skills/hard-bug/LICENSE.txt) |

## Packages that are installed, not copied

`package.json`, the lockfiles and `mcp/requirements.lock` name them with their exact version. Each one brings its licence. Checked on 2026-12-24, those that end up inside something OikSys builds are:

- **The portal:** `pngjs` (MIT, 7.0.0, published 2023-02-20), `postgres` (Unlicense). In the pages, `lit-html` (BSD-3-Clause, by Google) and the menu script of Basecoat (MIT), which the build copies to `/_frame/v1/lib/` with their licences.
- **The Claude Desktop extension:** the portal uses `fflate` (MIT, 0.8.4) for the archive. The image build uses `esbuild` (MIT, 0.28.2) to include the stdio transport and schemas of `@modelcontextprotocol/sdk` (MIT, 1.32.3) and `zod` (MIT, 4.6.7). The download includes both MIT licences and the AGPL.
- **The mail of a person,** in the same image: `imapflow` (MIT, 2.15.0, by Postal Systems, published 2026-12-14), with the packages it brings, all MIT but `split2` (ISC): `@zone-eu/mailsplit`, `libmime`, `libqp`, `libbase64`, `encoding-japanese`, `iconv-lite`, `safer-buffer`, `pino` and its parts, `socks`, `smart-buffer` and `ip-address`. The tests use `imapkit` (MIT, 6.5.0), which is in no image.
- **The optional tool services image** includes the pinned TypeScript parser (Apache-2.0, with its licence in `node_modules/typescript`). The separate optional rebuilder image contains the [light-tool template dependencies](devkit/templates/light-tool/package.json) from its frozen lockfile, including Vite and Tailwind CSS (MIT), with their licences under `node_modules`.
- **Tools made with the kit and the connector's pages:** React, Radix UI, Tailwind CSS, `clsx` and `tailwind-merge` (MIT), and Lucide (ISC, with parts of Feather under MIT).
- **The connector's image:** packages under MIT, BSD, Apache-2.0 and PSF-2.0, and `certifi` (MPL-2.0). Its pages carry the two fonts of the table.

The [server build](deploy/server/Dockerfile) keeps the AGPL and this notice in `/app`, the [Unlicense](deploy/server/postgres-LICENSE.txt) for postgres and the Node.js notices in `/app/licenses`, and the font licences beside the fonts under `/app/public`. The [kit licence](devkit/LICENSE) accompanies the shared module catalogue under `/app/devkit`. The Debian notices remain in `/usr/share/doc`. The other services use upstream images directly. See [the publication checklist](docs/open-points.md#before-publication) for the connector image and built tools.
