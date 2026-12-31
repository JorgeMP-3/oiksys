---
name: oiksys-build
description: Build or correct anything in the code of OikSys (server, connector, pages, installer). Read it before writing and again before joining the change.
---

# Building in OikSys

On 29 December 2026 one in three of our changes corrected another of ours. And of 144 things that had been built, 57 had ended on a branch or in a retired repository. These two lists are for that. `CONTRIBUTING.md` says the rest.

## Before you write

Stop at the first that is enough:

1. **A program that already exists does it.** Connect it or link it. The owner decided it on 30 December 2026.
2. **OikSys already has it.** Look in `src/`, `public/_frame/`, `devkit/` and `docs/contracts/` first.
3. **Node, PostgreSQL or the browser do it,** or a dependency that is already here.
4. **The least that does the whole job,** with everything it touches: callers, texts, contract and test.

What nobody asked for is one line in the pull request, not code.

## Before you join it

Make happen the ones that your change can meet, inside the ten minutes of point 5 of `CONTRIBUTING.md`. Do it: reading the code is how we missed them.

1. **Something moves in the middle.** Between what a person reads and their yes, change the state, the name or the permission. Their yes is only for what they saw.
2. **It is cut half way and asked for again.** Stop it between two writes. Lose the answer. Repeat. Nothing twice, nothing by half, and it says what is left.
3. **It passes to another client or person.** The new one gets nothing of the one before, and the one before loses nothing of theirs.
4. **Somebody who may see only a part:** an administrator with one client, a guest, an agent. By direct request too, not only by the page.
5. **Two things that look the same:** a repeated name, or one that differs only in an accent, a hyphen or a capital, also when the list is longer than one page. An invisible character. A text written to pass for one of ours. On 31 December two of the three changes that a review held back were this one: a password for a provider, and a message for a channel.
6. **One who takes everything:** the largest file, twelve slow requests at once, a search that matches all. The others go on working.
7. **Going back.** The version before opens what this one stored.

Correct what you find. In the pull request, one line: which ones you tried, what you saw and how many minutes it took.

The second list covers 73 of the 85 faults that 15 reviews found in December 2026. The first follows `ponytail` (https://github.com/DietrichGebert/ponytail, MIT).
