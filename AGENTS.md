# OikSys

The portal a company works from, a connector for AI agents and a kit to build tools. What it is for: `docs/idea.md`. Its base: `docs/core.md`. What each program does and what the names mean: `docs/architecture.md`. How a change is made and reviewed: `CONTRIBUTING.md`. What is missing and in what order: [the plan](docs/plan.md).

## Language

Decided by the owner on 2026-12-23.

- **Everything about developing OikSys is in English:** code, names, comments, commits, branches, issues, pull requests, tests and documentation.
- **Text people read on screen is in Spanish**, kept in the page's string files, never inside the logic.
- **Talk to the owner in Spanish.**
- Pieces coming from `oiksys-app`, the previous repository, move to English when they come in. Do not rename technical identifiers that other pieces depend on (`nexo-…`): those are contracts.

## What cannot fail

- **Only invented data.** No real company, client, person, address or password, in code, tests or documents. What belongs to one company goes in its installation, `deploy/example/README.md`.
- **If in doubt, deny.** A permission that cannot be read is a no. An unknown figure is `null`, never zero.
- **What a piece promises is in `docs/contracts/`.** Change the contract and the code together.

## Skills

In `.agents/skills/`; Claude Code reads the same ones through `.claude/skills`. Use `oiksys-build` before writing code and again before joining it, `hard-bug` for a fault that a first correction did not end, and `oiksys-design` before writing the HTML or CSS of a page and again to judge its picture.

## Run and test

- `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm start` open the example company at <http://localhost:4393/>.
- `pnpm test` runs every test of the portal, the connector and the kit, and needs Docker. Some parts: `pnpm test start portal kit example connector`, any of them.
- One test of the portal: `node --test --test-global-setup=test-support/tmp.mjs tests/<name>.test.mjs`. Of the kit: `node --test devkit/tests/<name>.test.mjs`.
- Versions, the browser of the tests and what is skipped: `README.md`.
