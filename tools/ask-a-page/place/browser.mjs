// A browser for one ./show, started while the page is still being built. It only runs inside a turn of the machine (box
// turn), and it leaves when ./show ends, or after a minute.
import { existsSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";
import { TICKETS } from "./paths.mjs";

const ticket = path.join(TICKETS, process.argv[2]);
for (let i = 0; i < 20 && !existsSync(ticket); i++) await wait(100);
if (existsSync(ticket)) {
  const server = await chromium.launchServer({ args: ["--disable-gpu"] });
  writeFileSync(`${ticket}.new`, server.wsEndpoint());
  renameSync(`${ticket}.new`, `${ticket}.ready`);
  for (const end = Date.now() + 60000; existsSync(ticket) && Date.now() < end;) await wait(100);
  await server.close();
}
