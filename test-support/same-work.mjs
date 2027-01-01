// Inicio and the list of Clientes say the same of each client: what is read on screen in one and in the other, for each
// person of an example company. The three companies call it with their own server (tests/work-clients, work-workshop and
// work-clinic).
import assert from "node:assert/strict";
import { browsers, PATIENCE } from "./work-browser.mjs";

const engine = browsers(["computer"]).find((one) => one.launch);
/** Why it cannot run here, or false. */
export const noBrowser = engine ? false : "the engine is not installed";

/** @param {string} origin  @param {string[]} roles  the people to look at, as `?rol=` knows them */
export async function sameWork(t, origin, roles) {
  const browser = await engine.launch();
  t.after(() => browser.close());
  // One after the other and with one engine: what is compared is what the pages say, not how they are drawn.
  for (const role of roles) {
    const context = await browser.newContext(engine.context), page = await context.newPage();
    page.setDefaultTimeout(PATIENCE);
    const settled = () => page.waitForLoadState("networkidle"), rows = [];
    await page.goto(`${origin}/next/?rol=${role}`);
    await page.waitForSelector(".ok-row, .ok-none");
    await settled();
    // The total in Clientes counts the rows that wait in Inicio. Notices and the calendar are separate.
    const late = page.locator(".is-late button");
    if (await late.count()) await late.click();
    rows.push(...await page.locator(".ok-row").evaluateAll((all) => all.map((one) => ({ key: one.dataset.key, title: one.querySelector("b").textContent, said: one.querySelector(".ok-row-main").innerText }))));
    await page.goto(origin + "/next/clientes/");
    await page.waitForSelector(".ok-client, .ok-none");
    await settled();
    const clients = await page.locator(".ok-client").evaluateAll((all) => all.map((one) => ({ name: one.querySelector("b").textContent, line: one.closest(".is-waiting") ? one.querySelector(".is-work > span")?.textContent : null, more: Number(/y (\d+) cosas más/.exec(one.querySelector(".is-work")?.textContent ?? "")?.[1] ?? (one.querySelector(".is-work")?.textContent.includes("y otra cosa") ? 1 : 0)) })));
    assert.ok(clients.length, `${role} sees no client`);
    for (const [index, { name, line, more }] of clients.entries()) {
      // An application may call them by their own name, without the family beside it.
      const own = rows.filter(({ said }) => said.includes(name.split(" · ")[0]));
      assert.equal((line === null ? 0 : 1) + more, own.length, `${role}, ${name}: Inicio has ${own.map((one) => one.key).join(", ")} and Clientes says ${JSON.stringify([line, more])}`);
      if (own.length) {
        await page.locator("[data-client-row] .ok-row-main").nth(index).click();
        const work = page.locator(".ok-directory-lead .ok-directory-work");
        const rest = await work.locator(".ok-directory-more").allTextContents();
        assert.equal(await work.locator("a b").count() + Number(rest[0]?.match(/\d+/)?.[0] ?? 0), own.length, `${role}, ${name}: the lead and the card count the same work`);
      }
      // A signal of several clients says to each one how many are theirs; anything else, with the same words.
      if (own.length && own[0].said.split(" · ").filter((part) => clients.some((one) => part.includes(one.name))).length < 2) assert.equal(line, own[0].title, `${role}, ${name}`);
    }
    assert.doesNotMatch(await page.locator("body").innerText(), /Nada para ti/, "who has nothing says nothing");
    t.diagnostic(`${role}: ${rows.length} rows, ${clients.filter((one) => one.line).length} of ${clients.length} clients with something`);
    await context.close();
  }
}
