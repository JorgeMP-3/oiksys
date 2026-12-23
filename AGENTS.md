# OikSys

## Language

Decided by Jorge on 2026-12-23.

- **Everything about developing OikSys is in English:** code, names, comments, commits, branches, issues, pull requests, tests and documentation.
- **The server is in English:** machines, containers, networks, users, scripts and system configuration.
- **Work for Doyouwin is in Spanish:** guides, documents and texts used by its team.
- **Text people read on screen is in Spanish**, kept in the page's string files, never inside the logic.
- **Talk to Jorge in Spanish.**
- Pieces coming from `oiksys-app` move to English when they come in. Do not rename technical identifiers that other pieces depend on (`nexo-…`): those are contracts.

## Run and test

- `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm start` open the example company at <http://localhost:4393/>.
- `pnpm test` runs every test. One file: `node --test --test-global-setup=test-support/tmp.mjs tests/<name>.test.mjs`.
- Versions, the browser of the tests and the tests with a real PostgreSQL: `README.md`.

The rest of the context is still a draft and has not been approved.
