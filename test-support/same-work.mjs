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
    for (const view of ["mine", "arrived"]) {
      if (view !== "mine") await page.locator(`[data-ok-view="${view}"]:visible`).click();
      // What a slow source brings waits to be asked for.
      const late = page.locator(".is-late button");
      if (await late.count()) await late.click();
      // The notices already seen are folded, and are not waiting for anybody.
      rows.push(...await page.locator(".ok-row").evaluateAll((all) => all.map((one) => ({ key: one.dataset.key, title: one.querySelector("b").textContent, said: one.querySelector(".ok-row-main").innerText }))));
    }
    await page.goto(origin + "/next/clientes/");
    await page.waitForSelector(".ok-client, .ok-none");
    await settled();
    const clients = await page.locator(".ok-client").evaluateAll((all) => all.map((one) => ({ name: one.querySelector("b").textContent, line: one.querySelector(".is-work > span")?.textContent ?? null, more: Number(/y (\d+) cosas más/.exec(one.querySelector(".is-work")?.textContent ?? "")?.[1] ?? (one.querySelector(".is-work")?.textContent.includes("y otra cosa") ? 1 : 0)) })));
    assert.ok(clients.length, `${role} sees no client`);
    for (const { name, line, more } of clients) {
      // An application may call them by their own name, without the family beside it.
      const own = rows.filter(({ said }) => said.includes(name.split(" · ")[0]));
      assert.equal(line === null ? 0 : 1 + more, own.length, `${role}, ${name}: Inicio has ${own.map((one) => one.key).join(", ")} and Clientes says ${JSON.stringify([line, more])}`);
      // A signal of several clients says to each one how many are theirs; anything else, with the same words.
      if (own.length && own[0].said.split(" · ").filter((part) => clients.some((one) => part.includes(one.name))).length < 2) assert.equal(line, own[0].title, `${role}, ${name}`);
    }
    assert.doesNotMatch(await page.locator("body").innerText(), /Nada para ti/, "who has nothing says nothing");
    t.diagnostic(`${role}: ${rows.length} rows, ${clients.filter((one) => one.line).length} of ${clients.length} clients with something`);
    await context.close();
  }
}
