# A page through one MCP

Disposable experiment on the ask-a-page branch. Only invented data. Anyone on the tailnet who can reach the trial can read the source, make previews and use the invented identities. No sign-in, publication, hand-in or contact with an installed portal. Do not mount real data or reuse this endpoint for real users.

Run `box turn tools/page-door/make.sh` here once. This gives make.sh of the terminal trial its own container, disk, host port and tailnet address. It reuses that trial's two initial pages, the kit's pinned packages, compiler, simulator, frame, database template and version switch. Only the new container gets the bridge. To update the door itself run `tools/page-door/install.sh` after idle.

Connect a Streamable HTTP MCP client to the printed address ending in `/mcp`. On this machine `tools/page-door/ask '…'` gives Codex the single connector and an empty read-only folder. Use `node tools/page-door/measure.mjs '…'` for timing and optional thread ID as second parameter for a follow-up. Count calls and errors in `journalctl -u page-door -o cat` in the container. A call to a tool counts once, including calls grouped by the client. JSON-RPC handshakes do not count.

- `list_pages` returns the pages actually present, purposes, people and links. There are no links to the other trial.
- `page_guide` is the short authoring guide. `read_page` returns the current source, never stored rows.
- `write_page` takes fixed source fields and exact replacements against a version. Original seed pages are copy-only. A copy starts with its own empty data. One write at a time.
- `tools/page-door/look LABEL LINK` opens the returned link in the container with Chromium at two sizes. Its pictures go in the trial's kit/pictures/checks/LABEL. `box turn node tools/page-door/refuse.mjs ENDPOINT door-check` checks failures on a fresh disposable page named door-check.

The front speaks JSON-RPC over a Unix socket to an unprivileged process in a network namespace with only loopback. TypeScript parses the permitted files and limits imports. The build always uses fresh template files and fixed dependencies. No page tests, steps, custom CSS, build config or server code cross the door. The page runs in the simulator frame, first on a copy in a disposable browser. A deadline bounds the smoke test. These are trial precautions, not a sandbox for hostile tenants. In particular, a smoke test cannot detect every delayed or interaction-dependent failure.
