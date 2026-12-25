// Separate from the file and HTTP checks so those never need a browser or a database.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { previousLook, retired } from "./previous-look.mjs";

// No script, saved preference, frame name or data attribute can opt this module into the product's look.
const bare = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/nexo-ui.css">
<link rel="stylesheet" href="/_shell/v1/shell.css"></head>
<body class="nx ox"><div class="ox-app"><main class="ox-main"></main></div></body></html>`;

// Check what Chromium actually drew, including the font behind each CSS alias and its fallback chain.
async function appearance(page, module) {
  const style = await page.evaluate(async module => {
    const main = document.querySelector("main");
    const prefix = module ? "ox" : "ok";
    function sample(tag, className, text) {
      const el = document.createElement(tag);
      el.className = prefix + "-" + className;
      el.textContent = text;
      main.append(el);
      return el;
    }
    const button = sample("button", "btn is-primary", "Guardar");
    const number = sample("span", module ? "mono" : "num", "123");
    const card = sample("section", "card", "Ficha");
    button.id = "look-button";
    number.id = "look-number";
    card.id = "look-copy";
    // Finish layout so fonts for the new text are part of the promise.
    main.getBoundingClientRect();
    await document.fonts.ready;
    const square = el => getComputedStyle(el).borderRadius.split(" ").every(value => /^([0-4])px$/.test(value));
    const body = getComputedStyle(document.body);
    return {
      background: body.backgroundColor,
      action: getComputedStyle(button).backgroundColor,
      square: square(card) && square(button),
      ...(module ? {} : {
        accent: body.getPropertyValue("--ok-accent").trim().toLowerCase(),
        mode: document.documentElement.dataset.okMode,
        theme: document.documentElement.dataset.okTheme,
        brand: document.querySelector(".ok-brand-name")?.getAttribute("aria-label"),
      }),
    };
  }, module);
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument");
  for (const selector of ["button", "number", "copy"]) {
    const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#look-" + selector });
    const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
    // Chromium can include the weight of the variable font in the family name.
    style[selector] = fonts.map(font => font.isCustomFont ? font.familyName.replace(/ (Regular|Medium|SemiBold|Bold)$/, "") : "fallback: " + font.familyName);
  }
  return style;
}

// Called for every example server that tools/start.test.mjs has already started. Use fresh storage on
// each visit: a previous visit to the portal must not be what gives the bare module the right look.
export async function checkAppearance(t, address) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const mode of ["light", "dark"]) for (const module of [false, true]) {
    await t.test(`${mode}, ${module ? "bare module" : "home"}`, async t => {
      const page = await browser.newPage({ colorScheme: mode, reducedMotion: "reduce" });
      t.after(() => page.close());
      if (module) await page.route("**/bare/", route => route.fulfill({ contentType: "text/html", body: bare }));
      const response = await page.goto(address + (module ? "/bare/" : "/"));
      assert.equal(response.status(), 200);
      const dark = mode === "dark";
      if (!module && !dark) await t.test("the signed-in server retired the artwork", async () => {
        const wrong = previousLook("home.html", await response.body());
        // The signed-in server can rewrite the page, the frame and the module scripts at request time.
        for (const path of [...retired, "/_shell/v1/nav.json", "/_frame/v1/frame.json", "/_shell/v1/pre.js", "/manifest.webmanifest"]) {
          const answer = await page.request.get(address + path, { maxRedirects: 0 });
          if ((retired.includes(path) || path.endsWith("/nav.json")) && [404, 410].includes(answer.status())) continue;
          if (retired.includes(path) || !answer.ok()) wrong.push(`${path} returned ${answer.status()}`);
          else wrong.push(...previousLook(path, await answer.body()).map(problem => `${path}: ${problem}`));
        }
        assert.deepEqual(wrong, []);
      });
      assert.deepEqual(await appearance(page, module), {
        background: dark ? "rgb(11, 11, 15)" : "rgb(236, 238, 242)",
        action: dark ? "rgb(233, 235, 239)" : "rgb(0, 71, 255)",
        square: true, button: ["Archivo"], copy: ["Archivo"], number: ["JetBrains Mono"],
        ...(module ? {} : { accent: dark ? "#19e3f0" : "#0047ff", theme: "oiksys", mode, brand: "OikSys" }),
      });
    });
  }
}
