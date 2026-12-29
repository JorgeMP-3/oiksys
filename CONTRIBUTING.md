# Contributing

## Before you start

1. Start the portal and pass the tests as [README.md](README.md) says. If something there does not work, that is the first thing to fix.
2. Read [how it is built](docs/architecture.md): what each piece does and what the names mean.
3. For anything larger than a correction, open an issue first with what will be seen and how it will be checked. Check [the plan](docs/plan.md) for priorities and decisions still with the owner.

## How a change is made

1. **A branch from `integration`,** with a name that says what it does: `fix-event-order`. The pull request goes against `integration` too.
2. **One change per pull request.** Moving or renaming goes apart from changing what the program does, so that both can be reviewed.
3. **Commits that explain themselves:** one line that says what changes, in the imperative, and below it why, if it is not obvious.
4. **The tests with the change.** A correction brings the test that would have caught it.
5. **Only the tests that the change needs.** They share one machine, and what waits in the queue holds back everybody else.
   - While you work: the test files of what you touch, or one part (`pnpm test portal`).
   - The whole `pnpm test`, **once**, on the commit that is going to be joined, with zero failures. Changes that are joined together share one run.
   - Only documents, texts, colours or images: the tests that read them, and no more.
   - Never left out: who can see or change what, stored data, and installing, updating, restoring and going back.

   Say in the pull request what you ran, with its last line, what you checked by hand, and what you left out.
6. **Someone who did not write it reviews it.** They read it, use it, and run only the test of what they doubt, not the whole suite again. What is reviewed is joined in `integration`. `main` moves forward to a commit of `integration` each time the whole suite passes on it. Nothing is installed or published by it.

The tests do not run by themselves when a change is pushed: that line is the evidence.

| If you change | It also needs |
|---|---|
| Permissions or identity | Two people and two clients: what is allowed is seen and the rest is not, in the portal and through the connector |
| A database | A new numbered file in `src/migrations/`, and `REQUIRED_SCHEMA` in `src/db.mjs`. One that has already been applied is never edited. It only adds, so that the previous version of the program keeps working |
| What a piece answers or asks for | Its [contract](docs/contracts/README.md), in the same pull request |
| A page | Screenshots on a computer and on a phone, light and dark |
| `devkit/ui/`, `devkit/client/`, `devkit/server/`, `devkit/catalogue/` or `devkit/base/` | `../devkit/devkit preparar .` inside `example/`, which keeps a copy |
| The colours in `public/_shell/v1/shell.css` | `node devkit/scripts/tokens.mjs` |
| A dependency | Its exact version, published at least 14 days ago, with a licence compatible with the AGPL. Say why it is needed |
| The image of Authentik or PostgreSQL | What `rollback` will find: compare the migrations of both images, and the plan that an unopened invitation stores. Patches of Authentik have brought migrations |

## Portal database migrations

Run `node --test tests/migration-fingerprints.test.mjs` after adding a migration. Copy only the **new** entry
printed by the test into `tests/fixtures/migration-fingerprints.json`. Keep earlier entries unchanged.

The runner identifies files by number and records SHA-256 over the JSON array of SQL statements it executes.
It normalizes CRLF to LF and skips standalone `--` lines outside `$$` bodies. File and folder names can change.
Keep everything inside SQL statements, including function bodies, unchanged.

On the first upgrade from a release without fingerprints, `node src/db.mjs migrar` trusts the shipped files
for already applied steps. It cannot verify earlier edits. Later runs stop on a mismatch. Restore the original
file and put changes in a new migration. `node src/db.mjs version` still reports the applied version.

## Rules of the code

- **English** for everything about development: code, names, comments, commits, issues, tests and documentation. **Spanish** for what people read on screen, kept in the text files of each page and never inside the logic. `tests/english.test.mjs` fails when a name, a comment or a test is in Spanish or sends the reader to an issue of the previous repository. The test lists the exceptions and explains why each one stays.
- **Only invented data.** No name, address, figure or password of a real company or person enters the repository, not in a test either. What belongs to one company goes in [its installation](deploy/example/README.md).
- **If in doubt, deny.** A permission that cannot be read is a no, and an unknown figure is `null`, never zero.
- **A test is not skipped without writing why,** in the test itself. The command lists them all at the end.
- **Comments say why,** not what the line already says.
- **Names other pieces depend on are not changed** on their own (`nexo-…`, contract fields, settings): they need a new version of the contract.

## Where to add things

| To add | Go to |
|---|---|
| A tool for the team | [The kit](devkit/README.md). It does not touch this repository |
| An action for agents | [«Add a tool»](mcp/README.md#add-a-tool), in the connector |
| A text of the interface | `public/_frame/v1/es.js`, or `content/` if it is of the catalogue |
| Something the portal answers | `src/`, in a file of its own that `src/server.mjs` calls; its contract, and `openapi/bff.v1.json` |
| A module | [One file per module](docs/one-file-per-module.md) and the installation policy |

One test at a time:

```sh
node --test --test-global-setup=test-support/tmp.mjs tests/<name>.test.mjs    # portal
node --test devkit/tests/<name>.test.mjs                                      # kit
```

## Licence of what you contribute

What you contribute carries the licence of the files you change ([README](README.md#licence)). You keep your copyright. If you are not part of the project, sign each commit with `git commit -s`: it states that you may contribute that work, as the [Developer Certificate of Origin 1.1](https://developercertificate.org/) says.
