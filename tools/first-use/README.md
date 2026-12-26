# Replay the first morning

Use this **after** the unaided visit. The cases reproduce the routes observed on `dd993082`, including detours and cases that end without achieving the goal. The route names match the report. A successful replay means the expected screens appeared. It does not rate usability, measure time or prove that a simulated action reached another system.

Run inside an isolated test container with the Node and pnpm versions from the root README, the frozen dependencies, the portal build and Playwright's Chromium. Start at the repository root. Each call starts its own local example, opens one fresh browser context per task, shares that server's invented data across roles, then stops the browser and the server. Leave local ports 4393 to 4395 free. The first example start may install the frozen example tool dependencies. The browser only allows requests to the local example.

```sh
set -e
mkdir -p test-results
for company in example workshop clinic
do
  for size in phone desktop
  do
    node tools/first-use/replay.mjs "$company" "$size" "test-results/$company-$size"
  done
done
```

Run the container command under `box turn` on a shared test host. Use a new output directory for each run. Each contains viewport screenshots and `steps.json` with cumulative actions and scrolls at each picture. Inspect the pictures, including the final state after reload. A missing text checkpoint stops the run and saves a picture ending in `-stop.png`.

Each `route` in `journeys.mjs` has the role, then the phone and desktop stages. Each `shot` names a stage, lists its actions and gives one or more visible text checkpoints. An empty first stage records the starting screen. A pair of numbers taps or clicks at CSS pixel coordinates. A third number scrolls the list at that point by that many pixels. A string starting with `=` types one block in the focused field. Other strings identify keys, `reload` or `back`. Steps under `check` verify the result outside the action count. A7 includes a separate receipt in the receiving role. T4 starts with the handoff from T2 and C5 checks the arrival from C2.

The phone is Chromium with touch at 390 × 844. It does not reproduce an iPhone keyboard, browser chrome or native menus. Desktop is 1366 × 768. Both use Spanish and Madrid time. Coordinates and text can change with the day, data and build. If the interface moves, keep the same goals and counting rules, record the independent visit first, then update the routes for that build. A failed replay alone cannot establish that the new interface is harder to use.
