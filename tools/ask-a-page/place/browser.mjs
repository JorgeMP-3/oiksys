// The browser of the place: one Chromium, always open, that ./show uses to look at each page (ask-a-page-browser.service).
// If it falls, this ends with it and the service opens another one.
import { renameSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { BROWSER } from "./paths.mjs";

rmSync(BROWSER, { force: true });
const server = await chromium.launchServer({ args: ["--disable-gpu"], handleSIGTERM: true });
server.on("close", () => { rmSync(BROWSER, { force: true }); process.exit(1); });
writeFileSync(`${BROWSER}.new`, server.wsEndpoint());
renameSync(`${BROWSER}.new`, BROWSER); // its address, whole or not at all
