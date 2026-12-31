# Contributing

## Before you start

1. Start the portal and pass the tests as [README.md](README.md) says. If something there does not work, that is the first thing to fix.
2. Read [how it is built](docs/architecture.md): what each piece does and what the names mean.
3. For anything larger than a correction, open an issue first with what will be seen and how it will be checked. Check [the plan](docs/plan.md) for priorities and decisions still with the owner.

## How a change is made

1. **A branch from `integration`,** with a name that says what it does: `fix-event-order`. The pull request goes against `integration` too.
2. **One change per pull request.** Moving or renaming goes apart from changing what the program does, so that each can be understood, and taken out, alone.
3. **Commits that explain themselves:** one line that says what changes, in the imperative, and below it why, if it is not obvious.
4. **The tests with the change.** A correction brings the test that would have caught it.
5. **Only the tests that the change needs, ten minutes at most.** They share one machine, and what waits in the queue holds back everybody else.
   - The test files of what you touch. If it is a page, that page, in one browser and on a phone size.
   - Only documents, texts, colours or images: the tests that read them, and no more.
   - Never left out: who can see or change what, stored data, and installing, updating, restoring and going back, for the part that you touch.
   - A test that fails and is not of what you changed is run once more, alone. If it passes, go on and say so in the pull request. One that does this twice is made reliable or taken out by whoever knows it: it is not run again and again.
6. **Use it once, and join it.** When those tests pass and whoever made it has used it as the person it is for, it goes into `integration` that same moment. First, read the list of files of the pull request: one that you did not touch means that your folder was behind, and that it would take away the work of somebody else. It waits for no review and for no run of the whole suite. If it breaks something there, whoever made it corrects it within half an hour or takes it out.
7. **The whole `pnpm test` runs beside the work, never in front of it:** on `integration` every night, and when `main` is going to move. Nobody runs it for one change.
8. **A review, only where it has to be.** Where a fault would let somebody see, change or lose what is not theirs, or could not be undone. It is one, of something whole and already joined, by someone who did not write it, in half an hour. What was not looked at by then is said. Whoever built it corrects what it finds and shows that point working. Nobody reviews a correction or a review, and the rest of the work goes on meanwhile. From joining it until that review has come, the pull request carries the label `review pending`.
9. **`main` receives** a commit of `integration` on which the whole suite has passed, counting what passed alone the second time, and whose reviews of point 8 are done. After a good night it moves by itself, unless something in it still carries `review pending`. Nothing is installed or published by it. Real people and real data only ever meet what is in `main`.

Say in the pull request what you ran, with its last line, what you checked by hand, and what you left out.

The tests do not run by themselves when a change is pushed: that line is the evidence.

| If you change | It also needs |
|---|---|
| Permissions or identity | Two people and two clients: what is allowed is seen and the rest is not, in the portal and through the connector |
| A database | A new numbered file in `src/migrations/`, and `REQUIRED_SCHEMA` in `src/db.mjs`. One that has already been applied is never edited. It only adds, so that the previous version of the program keeps working |
| What a piece answers or asks for | Its [contract](docs/contracts/README.md), in the same pull request |
| A page | Screenshots on a computer and on a phone, light and dark |
| `devkit/ui/`, `devkit/client/`, `devkit/server/`, `devkit/catalogue/` or `devkit/base/` | `../devkit/devkit preparar .` inside `example/`, which keeps a copy |
| The frame of the tools, `public/herramientas/` | `node devkit/scripts/frame.mjs` |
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
| An action for agents | [«Add an application read»](mcp/README.md#add-an-application-read), in the connector |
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
