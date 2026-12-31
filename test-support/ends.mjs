// Loaded in the process of each file of `pnpm test:portal` (--import). A file whose tests have all ended may stay open, for a server
// or a connection that nobody closed, and then it holds a place of the suite until the whole of it is cut, 49 minutes on 31 December
// 2026. Two minutes after its last test it says what is open and ends as a failure, so that it is run again alone.
import { after } from "node:test";

const LEFT = Number(process.env.OIKSYS_TEST_LEFT_OPEN_MS) || 120_000;
after(() => {
  setTimeout(() => {
    console.error(`${process.argv[1]}: its tests ended ${LEFT / 1000} seconds ago, and it still has open: ${[...new Set(process.getActiveResourcesInfo())].join(", ")}.`);
    process.exit(1);
  }, LEFT).unref();
});
