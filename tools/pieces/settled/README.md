# Half done: the files settled by hand to put 9, 3 and 4 over 0, 1 and 10

Stopped by the owner on 2026-12-26 at 12:50. Nothing here is finished.

`dd99308-f68159d` has the files that `cut` asked for, whole, for this chain: names, 0 (`bc5696ee`), 1 (`add882ed`), 10 (`b469099d`), 9 (`a68ef3b0`), 3 (`3740701b`) and 4 (`f68159d9`). Copy the folder to `/tmp/pieces-clashes/` and give:

    node tools/pieces/pieces.mjs cut --try --without 2,5,6,7,11,12,13 dd993082

With this chain it asked for nothing else, and the tests without a browser that were chosen for each step passed. If the branch of the last piece of the chain moves, the folder has to take its new name (`<proposal>-<that branch>`). If a file changes in a piece that is under it, settle that file again.

What is left, piece by piece:

- **0:** `a51e8ed5` has one test that fails in WebKit, «a page that is not for somebody any more is not seen again», in `tests/work-frame.test.mjs`. The rest of its browser tests were stopped half way. Its installation has to be rehearsed whole, with an application, over `537d6861`.
- **1:** all its browser tests pass, except that same one, which comes from 0. Then 1 and 10 are cut again over 0.
- **2:** over `e94f79c8`. 5 is now `47c5d5f5`: move it there. Its new browser test, in `tests/work-journeys.test.mjs`, has not run.
- **3 and 6** wait for the corrections of their authors, **11** for a browser test, and **5** for its browser tests.
- **12, 13, 14 and 8** are not cut.
