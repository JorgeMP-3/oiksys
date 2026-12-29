// The four applications inside the frame of the portal, in a company that has them all: the same menu and tabs as Inicio around a
// page that the portal does not write (public/_frame/v1/mount.js), what is seen before it comes and when it does not, and what an
// application that was open shows when the person of that browser, or what they may open, changes.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek, PAGES } from "../test-support/company-with-applications.mjs";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), FRAME = "/_frame/v1/module.html", REFUSED = /Content Security Policy|Refused to/;
const cookieOf = async (company, who) => (await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");

test("the server writes the frame of a module for each person, and for nobody else", async (t) => {
  const company = await start();
  t.after(company.close);
  await firstWeek(company);
  const ask = async (who, query = "") => fetch(company.address + FRAME + query, { redirect: "manual", headers: who ? { cookie: await cookieOf(company, who) } : {} });
  assert.deepEqual([(await ask(null)).status, (await ask("invitado")).status], [401, 403]);
  assert.equal((await (await ask("invitado")).text()).length, 0);
  const answer = await ask("dueno", "?current=appointments&at=/citas/"), html = await answer.text();
  assert.deepEqual([answer.status, answer.headers.get("cache-control")], [200, "private, no-store"]);
  assert.match(html, /<p class="ok-band-title" aria-hidden="true">Citas<\/p>/);
  assert.match(html, /<a href="\/citas\/"[^>]*aria-current="page"/);
  assert.doesNotMatch(html, /\[\[|<!--ok:(?!module)|\sstyle=/);
  // By its address, as pre.js asks before the page has said which entry is its own.
  assert.match(await (await ask("dueno", "?at=/campanas/")).text(), /data-ok-current="campaigns"[\s\S]*aria-hidden="true">Campañas</);
  // An entry that this person does not have has no name, and what comes in the address is only text.
  assert.match(await (await ask("empleado", `?current=${encodeURIComponent('"><img src=x>')}`)).text(), /data-ok-current="&quot;&gt;&lt;img src=x&gt;"[\s\S]*aria-hidden="true"><\/p>/);
  const others = await (await ask("empleado")).text();
  assert.ok(html.includes('href="/equipo/"') && !others.includes('href="/equipo/"'), "the menu is the one of who asks");
});

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 2 }, () => {
    let browser, company;
    before(async () => { [browser, company] = await Promise.all([launch(), start()]); await firstWeek(company); });
    after(async () => { await browser?.close(); await company?.close(); });
    const open = (title, use) => test(title, { timeout: 90_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
      const refused = [];
      tools.page.on("console", (message) => REFUSED.test(message.text()) && refused.push(message.text()));
      await use({ ...tools, to: (path) => tools.page.goto(company.address + path) });
      assert.deepEqual(refused, [], "nothing is refused by the policy of the application");
    }));
    const framed = (page) => page.locator(".ok-frame.is-module > .ok-page > .ok-stage > [data-ok-frame]"), menu = (page) => page.locator(wide ? ".ok-side" : ".ok-bar");
    /** What the frame is made of on this size, as it is on the screen. */
    const shape = (page) => page.evaluate((places) => places.map((place) => { const { x, y, width, height } = document.querySelector(place).getBoundingClientRect(); return [place, ...[x, y, width, height].map(Math.round)].join(" "); }),
      wide ? [".ok-side", ".ok-side > .ok-brand", ".ok-band", ".ok-who.is-side"] : [".ok-crown", ".ok-crown > .ok-brand", ".ok-band", ".ok-bar", ".ok-who.is-top"]);

    open("from Inicio to each application and back, the frame is the same and in the same place", async ({ page }) => {
      const home = await shape(page);
      for (const [path, label] of Object.values(PAGES)) {
        const direct = menu(page).locator(`a[href="${path}"]`);
        // What is not among the tabs of a phone is in its menu.
        if (await direct.count()) await direct.first().click();
        else { await menu(page).locator('a[href="/next/todo/"]').click(); await page.locator(`.ok-all a[href="${path}"]`).click(); }
        await framed(page).waitFor();
        assert.equal(new URL(page.url()).pathname, path);
        assert.equal((await page.locator(".ok-band-title").innerText()).trim(), label);
        assert.equal(await page.locator(".ok-app").count(), 0, "nothing of the earlier frame");
        assert.deepEqual(await shape(page), home, label);
        assert.equal(await menu(page).locator("[aria-current]").count(), 1, label);
        // Its own title is for whoever listens to the page: on the screen it is once.
        assert.equal(await page.locator(".ok-stage h1:not([data-ok-titled])").count(), 0, label);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} fits`);
        await menu(page).locator('a[href="/next/"]').first().click();
        await page.locator("[data-ok-home]").waitFor();
      }
    });

    open("nothing of the application is seen before its frame, and the place of the menu is there", async ({ page, to }) => {
      let release;
      await page.route(`**${FRAME}*`, async (route) => { await new Promise((done) => { release = done; }); await route.continue(); });
      await page.goto(company.address + "/citas/", { waitUntil: "commit" });
      await page.locator("body > [data-ok-frame]").waitFor({ state: "attached" });
      const look = () => page.evaluate(() => { const host = document.querySelector("[data-ok-frame]"), shape = getComputedStyle(document.body, "::before"); return [getComputedStyle(host).visibility, shape.content, shape.left]; });
      await page.waitForFunction(() => getComputedStyle(document.body, "::before").position === "fixed");
      assert.deepEqual(await look(), ["hidden", '""', wide ? "224px" : "0px"]);
      while (!release) await page.waitForTimeout(20);
      release();
      await framed(page).waitFor();
      assert.deepEqual((await look()).slice(0, 2), ["visible", "none"]);
    });

    open("without its frame the application goes on, with a way to Inicio", async ({ page, to }) => {
      await page.route(`**${FRAME}*`, (route) => route.fulfill({ status: 503, body: "" }));
      await to("/citas/");
      await page.locator("[data-ok-frame-error] > .ok-link").waitFor();
      assert.equal(await page.locator("[data-ok-frame-error] > .ok-link").getAttribute("href"), "/");
      await page.locator(".cit").getByText("Fotos del local").first().waitFor();
      await page.unroute(`**${FRAME}*`);
      await page.route("**/_frame/v1/mount.js*", (route) => route.abort());
      await to("/citas/");
      await page.locator("[data-frame-home] > a").waitFor();
      await page.locator(".cit").getByText("Fotos del local").first().waitFor();
    });

    open("somebody else signs in on another tab: the application that was open is not seen any more, and then it is theirs", async ({ page, to }) => {
      await to("/citas/");
      await framed(page).waitFor();
      const name = page.locator(wide ? ".ok-who.is-side" : ".ok-who.is-top"), had = await name.textContent();
      assert.match(had, /Nora|Marta|Lucía|[A-Z]/);
      const again = page.waitForEvent("load"), other = await page.context().newPage();
      await other.goto(`${company.address}/__entrar?quien=empleado`);
      await other.locator("[data-ok-home]").waitFor();
      await again;
      await framed(page).waitFor();
      assert.notEqual(await name.textContent(), had);
      assert.equal(await menu(page).locator('a[href="/equipo/"]').count(), 0);
    });

    if (!wide) open("what an application keeps at the foot of a phone is over the tabs, also with a form open", async ({ page, to }) => {
      await to("/campanas/");
      await framed(page).waitFor();
      await page.locator(".cam-list a, .cam-list button").first().click();
      const foot = page.locator(".cam-do");
      await foot.waitFor();
      const under = async (place) => { const [own, bar] = await Promise.all([place.boundingBox(), page.locator(".ok-bar").boundingBox()]); return own.y + own.height - bar.y; };
      assert.ok(await under(foot) <= 1, "the buttons are over the tabs");
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      assert.ok(await under(foot) <= 1, "and at the end of the page");
      // With the keyboard, the tabs leave.
      await foot.getByRole("button").first().click();
      const text = page.locator("textarea:visible").first();
      if (await text.count()) {
        await text.focus();
        await keyboard(page, 420);
        assert.ok(await text.isVisible());
        await keyboard(page);
      }
    });
  });
}
