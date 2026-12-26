# Splitting the interface proposal into pieces

The proposal of the interface is one branch that nobody can review whole, and it goes on changing. `pieces.mjs` makes from it one branch for each piece, over `integration`, each on the one before. What each piece is and in what order it is joined: [`docs/interface-plan.md`, section 6](../../docs/interface-plan.md#6-the-construction).

This tool is not part of the product. It lives in the branch `JorgeMP-3/interface-pieces` and goes away with the last piece.

## The four orders

Bring the last of GitHub first (`git fetch`). Without a revision, they take the `source` of `pieces.json`.

| Order | What it does | Does it move branches? |
|---|---|---|
| `node tools/pieces/pieces.mjs list [REVISION]` | What each piece weighs, and the files of the proposal that are nobody's | No |
| `node tools/pieces/pieces.mjs cut [REVISION]` | Makes again, from that revision, every branch there is | Yes, all or none. `--try` moves nothing, `--push` leaves them on GitHub |
| `node tools/pieces/pieces.mjs start PIECE [REVISION]` | Opens the branch of the next piece, on the last one there is, or on the one that `--over` says | Only the new one |
| `node tools/pieces/pieces.mjs check PIECE` | What a branch asks for and does not have, the styles it draws with and left behind, what it touches and is not its own, and what it leaves out of the proposal | No |

It reads and writes git objects and branches, never the files of a folder. If a branch is open in a folder, it says where: `git reset --hard` there brings it up to date.

## When the proposal changes

`git fetch`, and `cut`. It says one of three things:

- **The branches it has made.** Run the tests of each one ([which](../../docs/interface-plan.md#what-each-piece-carries-and-its-tests)), and `cut --push`.
- **Files to settle.** Both the piece and the proposal have changed the same lines. They are left, with marks, in `/tmp/pieces-clashes/<revision>-<branch>/PIECE/PATH` (or in `--resolved FOLDER`). Leave there each one whole and without marks, and give the same order again. No branch has moved meanwhile. A file put there by hand also goes before one that merged by itself, and before one that only the piece has. It counts for every commit of the piece that touches it. When its commits must not be mixed, make a folder `PIECE.1` first: then each one has its own, `PIECE.1`, `PIECE.2`… and `PIECE` for the last.
- **A file that is nobody's.** The proposal has a new one. Say in `pieces.json` which piece it is of.

When `integration` has given other names to functions or to files of code, the branches cut before are read with the new ones (`words.mjs` takes them from what `integration` changed). Only a name that no longer exists there, and that was always changed for the same one, is changed.

Two lines ask for nothing and are read anyway:

- **«Shared, and what the proposal has changed came in whole».** The merge was clean, but it may have brought something of a later piece.
- **«Places that this piece leaves out have changed, and stay out».** The piece had already decided not to have that part. The new text is in the file it names, ending in `.left-out`: if something in it is of this piece after all, put the file by hand, as above.

## When a review changes a piece

Commit it in the branch of the piece, and `cut` with the revision it already had: the pieces on top are made again over it. `cut` and `check` say the number of the difference of each piece (`git diff UNDER..PIECE | git patch-id --stable`): while it is the same, a review of it still holds. When a piece has been joined to `integration`, `cut --joined 0` makes the rest over the new base.

## To open the next piece

`start 10` takes whole the files that only that piece has, and lists the ones it shares. Cut those by hand from the proposal: what is of a later piece stays out, and so does what is simulated. Then add its commit with `git commit --amend`, keeping the last lines of the message:

```
Piece: 10
Cut-from: <the revision of the proposal>
Cut-base: <the commit of integration under it>
```

They are how the tool knows, later, what has changed since. A piece can have several commits: only the first one carries them.

### Several at the same time

`start 3 REVISION --over 1` and `start 6 REVISION --over 1` open two branches from the same place, each in its folder. Nobody waits for the other, and each one is reviewed against piece 1. One person, and only one, gives the order `cut`: it puts the finished ones on one another, in the order of the list, and joins their parts of the shared files. `--without 6` leaves alone the ones that are still being cut. All start from the same revision of the proposal.

This works for pieces that share little. The ones that share the same functions (9, 11 and 5, in Inicio) go one after another.

## `pieces.json`

- `pieces`, in the order they are joined: `own` is the files that only that piece touches. `server`, if it has it, is the branch of a pull request that the piece needs and `integration` does not have yet: `cut` merges it under the first commit of the piece, not in it, and stops doing so when `integration` has it.
- `shared`: the files of several pieces, with all of them.
- `never`: what serves to try the proposal and is not joined.

A file is in one of the three, once. `*` does not cross folders and `**` does. To change the order of pieces that are not cut yet, change it in the list.

## Its test

`node --test tools/pieces/pieces.test.mjs`. It makes a small repository in a temporary folder and needs nothing else.
