// What the agent of a person is told that waits for them is what that person has in front (oiksys.agent-home.v1): the same rows, in the same order and with the
// same words, read from the page itself in a browser. Whoever changes one of the two, and not the place where both come from (home-model.js for which rows and
// in which order, home-words.js for what each one says), finds out here. What each agent may not see is in agent-home.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { agencyWithAgents, LINES, MOVE } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const closers = [], together = { after: close => closers.push(close) }, start = await companyWithApplications(together);
const [{ name, launch, context }] = browsers(["computer"]), I = (await import("../public/_frame/v1/es-home.js")).default;
const plain = text => text.replace(/\s+/g, " ").trim(), keyOf = url => new URL(url, "http://portal").searchParams.get("abre");

// Of the file and not of the group: with only the tests of another engine nobody enters the group, and the folder of the company stayed.
after(async () => { for (const close of closers.reverse()) await close(); });

describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let f, browser;
  before(async () => {
    f = await agencyWithAgents(together, start, { hold: 0 });
    browser = await launch();
    closers.push(() => browser.close());
    const { api, clients, people, ok } = f, bakery = clients["Obrador Lumbre"], driving = clients["Autoescuela Timón"];
    // One of each kind, besides the first week: a question of a colleague, a change that an agent prepared, and something that was withdrawn today.
    const [{ id: area }] = ok(await api.luis(`/api/bff/v1/clients/${bakery}/request-areas`)).areas;
    ok(await api.luis("/api/bff/v1/requests/" + randomUUID(), "PUT", { client_id: bakery, area, question: "¿Hasta cuándo se puede encargar el roscón?", about: null }));
    const day = f.visits.today(), ahead = days => new Date(Date.parse(day + "T12:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
    f.visits.make({ id: randomUUID(), client: driving, date: ahead(9), time: "10:00", reason: "Fotos de los coches" }, people.marta);
    for (const [time, reason] of [["00:00", "Entrega de madrugada"], ["23:59", "Cierre del horno"]]) f.visits.make({ id: randomUUID(), client: bakery, date: day, time, reason }, people.luis);
    const agent = await f.connect("marta", [...Object.values(LINES), MOVE]), { status, body } = await f.wire.ask(agent, "proposals/v1/prepare", { operation: MOVE, input: { client: "Autoescuela Timón", date: ahead(20), time: "12:00" } });
    assert.equal(status, 200, JSON.stringify(body));
    const gone = ok(await api.marta("/api/campanas/v1/inicio")).items.find(({ title }) => title === "Horario de enero");
    ok(await api.nora("/api/campanas/v1/retirada", "POST", { id: gone.id, n: 1 }));
  });

  const rows = page => page.evaluate(() => [...document.querySelectorAll(".ok-turns .ok-turn:not([data-later])")].map(one => ({ key: one.dataset.key, title: one.querySelector(".ok-row-main b").textContent, line: one.querySelector(".ok-row-context > span").textContent,
    apart: Boolean(one.closest("ul").previousElementSibling?.matches(".ok-turns-later")) })));
  const ready = page => page.locator('.ok-turns[aria-busy="false"]').waitFor();
  /** What the page shows, as the agent would be told it. */
  async function shown(page) {
    // It is where they come in, and only the first time: what somebody withdrew is told once in each browser.
    await ready(page);
    for (const more = page.locator(".ok-turns button.ok-older"); await more.count();) await more.first().click();
    const all = await rows(page), day = await page.locator(".ok-day li").allInnerTexts(), said = await page.locator("#ok-turns").innerText();
    await page.goto(f.address + "/next/?ver=llegado"); await ready(page);
    return { said: plain(said), waits: all.filter(({ apart }) => !apart).map(({ key, title, line }) => [key, plain(title), plain(line)]), past: all.filter(({ apart }) => apart).map(({ key }) => key), day: day.map(plain),
      notices: (await rows(page)).filter(({ apart }) => !apart).map(({ key, title, line }) => [key, plain(title), plain(line)]) };
  }
  // In the page the change that somebody asks for ends the line. The agent has those words apart, in `wrote`, and nothing else is asked of whoever reads.
  const told = row => [keyOf(row.url), plain(row.title), plain((row.says ?? row.client?.name ?? "") + (row.wrote && !row.asks ? `: «${row.wrote[0].text}»` : ""))];
  const asTold = ({ count, waits, day, notices }) => ({ said: plain(I.waits(count)), waits: waits.map(told), past: day.filter(({ past }) => past).map(({ url }) => keyOf(url)).reverse(), day: day.map(({ time, title }) => [time, title]), notices: notices.map(told) });

  for (const [who, enters] of [["marta", "dueno"], ["nora", "nora"], ["bea", "bea"], ["luis", "empleado"]])
    test(`${who}'s agent is told what is in their page: the same rows, in their order and in their words, how many wait and the day`, { timeout: 120_000 }, t => openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=" + enters, ready: "[data-ok-home]" }, async ({ page }) => {
      const agent = await f.connect(who), ask = async () => { const { status, body } = await f.look(agent); assert.equal(status, 200, JSON.stringify(body)); 
        // Nora and Bea have not connected Plane: a row says it to them, and their agent is told that there may be more there.
        assert.deepEqual([body.failed, body.partial, body.not_allowed, body.more], [[], ["nora", "bea"].includes(who) ? ["Tareas"] : [], [], 0]); return body; };
      const before = await ask(), seen = await shown(page), body = await ask();
      // A minute may have gone by between the two: what was said a moment before is as good.
      const { day, ...rest } = asTold(body), { day: dates, ...own } = seen, { day: _, ...earlier } = asTold(before);
      if (JSON.stringify(own) !== JSON.stringify(earlier)) assert.deepEqual(rest, own);
      assert.equal(dates.length, day.length);
      for (const [n, [time, title]] of day.entries()) assert.ok(dates.some(one => one.includes(time) && one.includes(title)), `${n}: ${time} ${title} in ${dates}`);
      assert.ok(body.waits.length > 0);
      // And what somebody wrote is read there with the same words, where the address says.
      const quoted = body.waits.find(({ wrote }) => wrote);
      if (quoted) {
        await page.goto(f.address + quoted.url); await ready(page);
        const lead = plain(await page.locator(".ok-lead").innerText());
        for (const text of [quoted.title, ...quoted.wrote.map(({ text }) => text)]) assert.ok(lead.includes(plain(text)), text + " in " + lead);
      }
      if (who === "marta") {
        assert.deepEqual([body.waits.filter(({ by_agent }) => by_agent).length, body.waits.filter(({ withdrawn }) => withdrawn).map(({ title }) => title), body.waits.some(({ title }) => title === "¿Hasta cuándo se puede encargar el roscón?")], [1, ["Horario de enero"], true]);
        assert.deepEqual([body.day.some(({ past, noted_by: by }) => past && by === "Luis Pardo"), body.day.some(({ past }) => !past)], [true, true]);
      }
    }));
});
