---
name: hard-bug
description: Find the cause of a fault that is still there after a first correction, that comes and goes, or of something that became slow.
---

# A fault that does not give in

An ordinary fault is corrected without this.

1. **First, one command that shows it.** Before any theory: a test, a request, a page driven by the browser, a saved answer played back, or the smallest piece that still fails. It fails with exactly what the person saw, says the same every time and takes seconds. If the fault comes and goes, repeat it a hundred times, in parallel or slower, until it fails often enough to compare.
2. **Make it smaller.** Take one thing away and run it again, until everything left is needed for it to fail.
3. **Three causes, the likeliest first,** each with what it predicts: «if it is X, changing Y makes it go». One that predicts nothing is thrown away.
4. **One change at a time.** Start every line you print with the same odd word, to take them all out afterwards. For slowness, measure before you touch anything.
5. **The command becomes the test,** if it goes in by the same door as the person. See it fail without the correction and pass with it.

Thirty minutes without a command that shows it: stop, and say what you tried and what you would need.

Adapted from `diagnosing-bugs` of https://github.com/mattpocock/skills, MIT, © 2026 Matt Pocock (`LICENSE.txt`). Changed: a fifth of its length, a time limit, and nothing waits for an answer.
