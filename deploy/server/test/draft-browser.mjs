// Optional check of the actual sheet produced by the isolated compiler, in both modes.
// Run with node deploy/server/test/rebuilder.mjs --browser.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

export async function inspectSheet(css) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route("**/*", route => route.abort());
    for (const mode of ["light", "dark"]) {
      // The exact uncoloured button that inherited white ink from a blue Lead.
      await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
      await page.setContent(`<html lang="es" data-theme="${mode}"><body class="nx ox" data-oiksys-module="mi-herramienta"><main id="root">
        <section data-slot="lead" class="bg-accent text-accent-ink dark:bg-surface dark:text-fg dark:border-l-4 dark:border-hero-bar grid gap-6 p-6 lg:col-span-2">
          ${["bg-surface", "bg-surface-2", "bg-surface-3", "bg-white"].map(bg =>
            `<button type="button" class="flex min-h-16 w-full items-center gap-4 border-2 ${bg} px-4 py-3 text-left text-h1 font-bold disabled:opacity-50"><span class="break-words">Obrador Lumbre</span></button>`).join("")}
        </section></main></body></html>`);
      for (const path of ["public/styles.css", "public/_shell/v1/shell.css"]) await page.addStyleTag({ content: await readFile(path, "utf8") });
      await page.addStyleTag({ content: css });
      const inks = await page.locator("button").evaluateAll(nodes => nodes.map(button => ({
        ink: getComputedStyle(button.firstChild).color,
        ground: getComputedStyle(button).backgroundColor,
      })));
      assert.equal(inks.length, 4);
      for (const [i, { ink, ground }] of inks.entries()) {
        assert.notEqual(ground, "rgba(0, 0, 0, 0)");
        assert.equal(ink, mode === "light" || i === 3 ? "rgb(11, 11, 15)" : "rgb(233, 235, 239)");
        assert.notEqual(ink, ground);
      }
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/lead-after-" + mode + ".png" });
    }
  } finally { await browser.close(); }
}
