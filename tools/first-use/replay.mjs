// Replay only after the unaided visit. Coordinates describe a specific build and viewport.
import { chromium } from "playwright-core";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { journeys } from "./journeys.mjs";

const [company, size, output] = process.argv.slice(2);
const phone = size === "phone";
const port = { example: 4393, workshop: 4394, clinic: 4395 }[company];
if (!Number.isInteger(port) || !["phone", "desktop"].includes(size) || !output)
  throw new Error("Specify example|workshop|clinic, phone|desktop and a new output directory.");
const origin = "http://127.0.0.1:" + port;
const viewport = phone ? { width: 390, height: 844 } : { width: 1366, height: 768 };
const rows = [];

async function open(browser, role) {
  const page = await browser.newPage({ viewport, hasTouch: phone, isMobile: phone, locale: "es-ES", timezoneId: "Europe/Madrid" });
  page.setDefaultTimeout(6500);
  await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin + "/next/?rol=" + encodeURIComponent(role));
  return page;
}

async function visible(page, text) {
  // Check that at least one match intersects the viewport, without scrolling it into view.
  // The workshop calculator runs inside the local tool frame.
  const matches = () => page.frames().map(frame => frame.getByText(text).filter({ visible: true }));
  const until = Date.now() + 7000;
  do {
    const found = await Promise.all(matches().map(match => match.evaluateAll(elements => !elements.length ? false : new Promise(resolve => {
      const observer = new IntersectionObserver(entries => {
        observer.disconnect();
        resolve(entries.some(entry => entry.intersectionRatio > 0));
      });
      elements.forEach(element => observer.observe(element));
    }))));
    if (found.some(Boolean)) return;
    await page.waitForTimeout(100);
  } while (Date.now() < until);
  throw new Error("Missing visible text: " + text);
}

async function step(page, action, counts) {
  if (typeof action === "string") {
    if (action.startsWith("=")) {
      await page.keyboard.type(action.slice(1));
    } else if (action === "back") {
      await page.goBack();
    } else if (action === "reload") {
      await page.reload();
    } else {
      await page.keyboard.press(action);
    }
  } else {
    const [x, y, delta] = action;
    if (delta) {
      await page.evaluate(([x, y, delta]) => {
        let area = document.elementFromPoint(x, y);
        while (area && !(area.scrollHeight > area.clientHeight && ["auto", "scroll"].includes(getComputedStyle(area).overflowY)))
          area = area.parentElement;
        (area || window).scrollBy(0, delta);
      }, action);
      counts.scrolls++;
      return;
    }
    if (phone) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
  counts.actions++;
}

async function replay(browser, journey) {
  const { id, role } = journey;
  const counts = { actions: 0, scrolls: 0 };
  const page = await open(browser, role);
  const pictures = [];
  let expected;
  try {
    for (const stage of journey[size]) {
      for (const action of stage.steps) {
        await step(page, action, stage.name === "check" ? { actions: 0, scrolls: 0 } : counts);
        // Space real clicks apart, including the time a sheet takes to open or close.
        await page.waitForTimeout(330);
      }
      for (expected of stage.text) await visible(page, expected);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      const file = id + "-" + stage.name + ".png";
      await page.screenshot({ path: join(output, file) });
      pictures.push({ file, ...counts });
    }
    rows.push({ id, role, ...counts, pictures });
    console.log(id, counts);
  } catch (error) {
    await page.screenshot({ path: join(output, id + "-stop.png") });
    rows.push({ id, role, ...counts, pictures, stopped: true });
    throw new Error(id + " route stopped near " + expected, { cause: error });
  } finally {
    await page.context().close();
  }
}

await mkdir(output);
const server = spawn(process.execPath, ["deploy/" + company + "/server.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), TZ: "Europe/Madrid", OIKSYS_INSTALLATION_DIR: "deploy/" + company },
});
const closed = once(server, "exit");
let browser;
try {
  const lines = createInterface({ input: server.stdout });
  for await (const line of lines) {
    if (!line.includes("OikSys is ready")) continue;
    browser = await chromium.launch();
    for (const journey of journeys[company]) await replay(browser, journey);
    break;
  }
  if (!browser) throw new Error("The local example failed to start.");
} finally {
  server.kill();
  await Promise.all([closed, browser?.close()]);
  await writeFile(join(output, "steps.json"), JSON.stringify({ company, viewport, rows }, null, 2) + "\n");
}
