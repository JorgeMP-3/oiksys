# Third-party notices

Work by other people that is copied into this repository. Keep these notices when you share it.

| Component | Where | Licence |
|---|---|---|
| Rubik, by the Rubik Project Authors | `public/brand/rubik-latin-variable.woff2` | SIL Open Font License 1.1: [text](public/brand/rubik-OFL.txt) |
| Archivo, by the Archivo Project Authors | `public/_frame/v1/fonts/` | SIL Open Font License 1.1: [text](public/_frame/v1/fonts/archivo-LICENSE.txt) |
| JetBrains Mono, by the JetBrains Mono Project Authors | `public/_frame/v1/fonts/` | SIL Open Font License 1.1: [text](public/_frame/v1/fonts/jetbrains-mono-LICENSE.txt) |
| Helpers of the connector adapted from three projects | `mcp/plane_mcp/tools/` | MIT: [authors, versions and text](mcp/THIRD_PARTY_NOTICES.md) |
| Three pictures of Orca's interface, by Lovecast Inc. | `docs/images/interface-research/orca-*.png` | MIT: [text](docs/images/interface-research/orca-LICENSE.txt) |
| GSAP 3.15.0, by GreenSock | `public/vendor/gsap/` | GreenSock's «no charge» licence: [notice](public/vendor/gsap/LICENSE.md). **It is not an open-source licence** |

GSAP moves some illustrations and the front page of the previous interface. It has to be replaced, or its terms confirmed, before this repository is made public: see [next steps](docs/next-steps.md).

## Packages that are installed, not copied

`package.json`, the lockfiles and `mcp/requirements.lock` name them with their exact version. Each one brings its licence. Checked on 2026-12-24, those that end up inside something OikSys builds are:

- **The portal:** `postgres` (Unlicense).
- **Tools made with the kit and the connector's pages:** React, Radix UI, Tailwind CSS, `clsx` and `tailwind-merge` (MIT), and Lucide (ISC, with parts of Feather under MIT).
- **The connector's image:** packages under MIT, BSD, Apache-2.0 and PSF-2.0, and `certifi` (MPL-2.0).

Whoever distributes a built version (an image or a package) has to include the notices of what it contains. No build does it yet.
