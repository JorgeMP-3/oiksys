# Inspecting the example screens

Run [tools/inspect.mjs](../tools/inspect.mjs) from the development host against a running **example installation with invented data**. The inspector signs in as the sample roles, follows local links, measures the rendered pages and saves a Spanish report with screenshots. It implements the common checks from [the interface plan, section 6](interface-plan.md) and the visual rules in [the research, section 8](interface-research.md).

## One command per installation

From the repository root, for a running local demo in the shared browser container, use

```sh
node tools/inspect.mjs http://127.0.0.1:4518 --out=agency-review
```

For the combined preview on this host, the following command looks up this machine's private DNS name. Use port 8445 for the agency, 8446 for the workshop or 8447 for the clinic.

```sh
node tools/inspect.mjs "https://$(tailscale status --json | node -pe 'JSON.parse(require("fs").readFileSync(0)).Self.DNSName.replace(/[.]$/,"")'):8445" --out=agency-preview
```

Choose a fresh output name for each run, or omit `--out` for a timestamp. Open `~/oiksys/notes/interface-screens/inspect/NAME/report.md`. The first section groups findings by severity, with up to 15 per screen. It gives the role, path, browser, viewport, theme, location and an image. Rectangles use left, top, width and height in CSS pixels. The coverage table links every measured view, including the ones with no findings. `results.json` retains all groups and measurement errors. Check those errors before interpreting a clean report.

## What must already be running

- The development host provides Node.js, Incus, tar and the shared container `oiksys-interface-screens-20261225`. The tool copies itself into the container and uses its existing `/srv/tools/place.sh` queue. Playwright Core is under `/opt/browsers` and Chromium and WebKit are under `/opt/ms-playwright`. Each browser closes before the next group. Leave `SHOTS` unset on the host. A local HTTP address refers to the container's loopback interface.
- The private HTTPS option requires Tailscale on the host. The address must match this host's DNS name and one of the three preview ports. The inspector connects the browser to that one local preview through Incus standard input and output. It does not open a host listener. The browser validates the preview certificate.
- The accessibility pass uses a local copy of axe-core. The original run used 4.10.3 at `/tmp/run-inspect-screens/axe.min.js` in the container. A copy installed under `/opt/browsers/node_modules/axe-core/` also works. If no copy is available the tool warns, continues the visual pass and reports zero axe views. There are no downloads.
- For a disposable demo, the existing host helper `sh ~/oiksys/notes/interface-screens/tools/show.sh 4518` copies the current worktree and starts the agency. Use a port assigned to you. Add `workshop` or `clinic` to select another example if present in the checkout. Stop your own server with `sh ~/oiksys/notes/interface-screens/tools/show.sh 4518 stop`. The helper and browser container belong to the development environment.

## Scope and repeat runs

The default covers both engines, light and dark, a touch viewport of 390 × 844 and desktop widths of 1024 and 1440 at 900 high. It selects the company's demo roles, including restricted accounts, and follows the menu, linked tabs and one linked detail per list. The inspector does not enumerate every possible filter combination or operate every control. The proposal's Probar strip is excluded from the style audit. It remains visible in screenshots.

| Option | Use |
| --- | --- |
| `--scope=joint --main --sweep --tabs=2 --axe-sample` | Fast pass over primary destinations. Two isolated roles share a browser. Themes and desktop sizes can change in place. Only admin and guests get the axe pass. |
| `--details=all` | Follow all discovered detail links on the same list path. |
| `--roles=admin --widths=390 --engines=webkit --modes=light` | Reproduce one phone configuration. |
| `--paths=/next/,/next/clientes/` | Choose local paths explicitly. Quote the full option when it includes query strings. |
| `--reference=NAME` | Compare with an earlier output for the same company. Without it, the inspector uses Inicio and Clientes from this run where available. |
| `--read-only --widths=390` | Exercise search, keyboard navigation and deliberately slow reads on the agency. No saves or sign-out. |
| `--journeys-only --widths=390,1440` | On a disposable local demo only, exercise save failures, completion and undo, keyboard focus, a refused read, account changes and sign-out followed by Back. This can change the demo's data. Shared HTTPS previews reject it. |
| `--revision=LABEL --resume` | Continue an interrupted run with the same output name, revision, target and options while the container still has its files. |
| `--report` | Rebuild a report from previously copied group JSON files using the same address and output name. No browser starts. Omit engine and width filters to include every group. |

Run `node tools/inspect.mjs --help` for the other filters. Keep the report, JSON and images together outside the repository. Never use real accounts or production data.

## Interpreting signals

Cumulative layout shift (CLS) is measured on fresh Chromium loads, with a threshold of 0.1. WebKit does not expose that metric. The delayed-read checks compare element positions and before/after images. The first animation frame approximates the first paint. Check the images before treating that signal as a visible flash. A simulated refusal cannot establish what happens when an administrator revokes a real grant mid-session.

Inspect incomplete contrast checks, clipped context, unusual colours or sizes, empty space and label differences by eye. A single title size and a short list due to permissions can both be intentional. The expected role menus and client counts describe the example fixtures and may change when another person edits a shared demo. A touch viewport in WebKit does not reproduce an iPhone's software keyboard, safe areas or physical touch behaviour. Run the keyboard and failure journeys separately from a visual pass.
