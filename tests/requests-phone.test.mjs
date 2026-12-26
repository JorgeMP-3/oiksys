// Peticiones on an iPhone: what is written and the button that sends it are seen together with the keyboard open, and who
// one is stays in sight until then. The sizes are the measured ones of tests/work-phone.test.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import { startRequests } from "../deploy/example/requests/start.mjs";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";

const { agents, change, order } = JSON.parse(await readFile(new URL("../deploy/example/requests/agency.json", import.meta.url)));
const PAGE = { width: 402, height: 718 }, SEEN = 419, ADDRESS = 42;
let demo;
before(async () => { demo = await startRequests({ port: 0, desk: (o) => actedDesk({ ...o, pace: 20 }) }); });
after(() => demo?.close());

for (const { name, launch, context } of browsers(["phone"])) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (title, path, ready, use) => test(title, (t) => openOn(t, { browser, context: { ...context, viewport: PAGE }, origin: demo.address, path, ready: ".rq-guide[open]" }, async (o) => {
    await o.page.locator(".rq-guide").getByRole("button", { name: "Cerrar" }).click();
    await o.page.waitForSelector(ready);
    // The guide opens by itself only while nobody has begun: whatever happens, the next one finds the first day.
    try { await use(o); } finally { await o.api("/api/requests/v1/demo", "POST", { restart: true }); }
  }));
  const whole = async (page, what, field, from, to) => {
    const box = await field.boundingBox();
    assert.ok(box && box.y >= from && box.y + box.height <= to, `${what} is seen: ${JSON.stringify(box)} between ${from} and ${to}`);
    assert.ok(await field.evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(), over = document.elementFromPoint(left + width / 2, top + height / 2); return node.contains(over) || over?.contains(node); }), `nothing is over ${what}`);
  };
  // Safari puts the middle of the field in the middle of what is seen, so what goes with it has to be near.
  const near = async (field, others) => {
    const own = await field.boundingBox(), middle = own.y + own.height / 2, half = SEEN / 2;
    for (const [what, one] of Object.entries({ field, ...others })) { const box = await one.boundingBox(); assert.ok(box.y > middle - half && box.y + box.height < middle + half - ADDRESS, `${what} is seen with the field: ${JSON.stringify(box)}`); }
  };

  test("the first button is for her agent, with the errand written, and by hand beside it until it cannot", (t) => openOn(t, { browser, context: { ...context, viewport: PAGE }, origin: demo.address, path: "/requests/?rol=video", ready: ".rq-guide[open] .rq-both" }, async ({ page, api }) => {
    const demoIs = (body) => api("/api/requests/v1/demo", "POST", body), first = page.locator(".rq-story > li").first(), hrefs = (from) => from.evaluateAll((all) => all.map((one) => one.getAttribute("href")));
    try {
      const pair = first.locator("a"), [write, ask] = [await pair.nth(0).boundingBox(), await pair.nth(1).boundingBox()];
      assert.deepEqual(await hrefs(pair), ["/requests/step/write", "/requests/step/ask"]);
      assert.ok(write.y === ask.y && ask.x > write.x && write.y + write.height < PAGE.height, `both in one line, without moving the page: ${JSON.stringify([write, ask])}`);
      // Without her agent, by hand is the only way and the guide says why. The page finds out by itself.
      await demoIs({ area: "video", mode: "off" });
      await first.getByText("Su agente está apagado").waitFor();
      assert.deepEqual(await hrefs(first.locator("a")), ["/requests/step/ask"]);
      await demoIs({ area: "video", mode: "on" });
      await first.locator(".rq-both").waitFor();
      await page.locator(".rq-guide").getByRole("button", { name: "Cerrar" }).click();
      assert.deepEqual(await hrefs(page.locator(".rq-strip a.rq-next")), ["/requests/step/write"]);
      // One press takes to what is going to be sent, and another one sends it.
      await page.locator(".rq-strip a.rq-next").click();
      const own = page.locator(".rq-write"), { example } = (await api("/api/requests/v1/my-agent")).body;
      await own.waitFor();
      assert.equal(await own.locator("textarea").inputValue(), example);
      await near(own.locator("textarea"), { send: own.getByRole("button", { name: "Enviar" }) });
      // It is an offer, and nothing of it is kept as if somebody had written it.
      assert.equal(await page.evaluate(() => Object.entries(sessionStorage).filter(([key, value]) => key.startsWith("ok:draft:") && value.includes("carrusel")).length), 0);
      await own.getByRole("button", { name: "Enviar" }).click();
      await page.locator(".rq-answer").waitFor();
      await page.locator(".rq-strip a.rq-next", { hasText: "Marta" }).waitFor();
      // Opened again, the guide says from the first instant what is so now, and not what it said when it was closed.
      const opened = await page.evaluate(() => { document.querySelector("[data-rq-open]").click(); const now = document.querySelector(".rq-guide[open] [data-now]"); return [now.querySelector("b").textContent, now.querySelector("a").textContent, document.querySelectorAll(".rq-guide .rq-both").length, document.querySelectorAll(".rq-guide [data-done]").length]; });
      assert.deepEqual(opened, ["Marta decide", "Ser Marta", 0, 2]);
      await page.locator(".rq-guide").getByRole("button", { name: "Cerrar" }).click();
      // Coming back to the page does not offer to send it again.
      await page.reload();
      await page.locator(".rq-answer").waitFor();
      assert.equal(await own.count(), 0);
    } finally { await demoIs({ restart: true }); }
  }));

  open("a new request is written and sent with the keyboard open, and until then who one is stays in sight", "/requests/?rol=video&nueva=1", "[data-rq-form=new]", async ({ page }) => {
    const own = page.locator(".ok-writes"), out = own.getByRole("button", { name: "Peticiones" }), send = own.getByRole("button", { name: "Enviar" }), subject = own.getByLabel("Asunto"), who = page.locator(".rq-strip > p");
    await whole(page, "who one is", who, 0, 60);
    await whole(page, "the way out", out, 40, 200);
    await whole(page, "the button", send, 40, 200);
    await subject.focus();
    await keyboard(page, SEEN);
    await own.getByLabel("Qué necesitas").fill("¿Qué foto va en la portada?");
    await subject.fill("Foto de la portada");
    for (const [what, field] of Object.entries({ out, send, subject })) await whole(page, what, field, 0, SEEN - ADDRESS);
    await send.click();
    await page.waitForSelector(".is-request");
    await keyboard(page);
    assert.match(await page.locator(".ok-panel-title").innerText(), /Foto de la portada/);
    assert.match(await page.locator(".ok-done").innerText(), /Petición enviada/);
    // Without buttons of its own, what has been done is at the foot and leaves no hole under it.
    const box = await page.locator(".ok-done").boundingBox();
    assert.ok(box.y + box.height >= PAGE.height - 1, JSON.stringify(box));
  });

  for (const [what, path] of [["a new request", "/requests/?rol=video&nueva=1"], ["a new to-do", "/next/?rol=video&nuevo=1"]]) open(`${what} leaves the strip in sight, and its own paper under it`, path, ".ok-panel.ok-writes", async ({ page }) => {
    // What is painted, because a shadow over the strip is not found by asking what is there.
    const box = await page.locator(".rq-strip").boundingBox(), form = await page.locator(".ok-writes").boundingBox(), painted = () => page.screenshot({ clip: box, animations: "disabled" });
    assert.deepEqual([box.y, box.width, form.y, form.y + form.height], [0, PAGE.width, box.height, PAGE.height], "one ends where the other begins");
    const now = await painted();
    await page.evaluate(() => { document.querySelector(".ok-writes").style.visibility = "hidden"; });
    assert.ok(now.equals(await painted()), "nothing is painted over the strip");
    await page.evaluate(() => { document.querySelector(".ok-writes").style.visibility = ""; });
    // On its side there is no height to spare: the form has the whole page, with its own way out.
    for (const width of [874, 750, 664]) {
      const size = { width, height: 330 }, out = page.locator(".ok-writes-back button");
      await page.setViewportSize(size);
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-ok-keyboard"));
      assert.deepEqual(await page.locator(".ok-writes").boundingBox(), { x: 0, y: 0, ...size });
      await whole(page, "the way out", out, 0, 60);
      assert.ok(await out.evaluate((node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return node.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)); }), "nothing is over the way out");
    }
  });

  open("with the keyboard open, the strip goes with what is seen and nothing of the page shows over the band", "/requests/?rol=video&ver=agente", ".rq-write", async ({ page }) => {
    await page.locator(".rq-write textarea").focus();
    // Safari shows a lower part of the page, and does not scroll it: 63 px is what it was in the simulator (q7.png). Then the
    // band goes up to the strip, over the line of the company, which is between the two when nothing is over what is seen.
    for (const top of [0, 63, 150]) {
      await keyboard(page, SEEN, top);
      const { bare, strip, band, company, who, colours } = await page.evaluate((top) => {
        const box = (one) => document.querySelector(one).getBoundingClientRect(), at = (x, y) => document.elementFromPoint(x, y), bare = [], band = box(".ok-band"), who = box(".rq-strip > p b");
        // From the top of the page, because under the clock Safari shows what is over the part that is seen.
        for (let high = 1; high < band.bottom; high += 3) for (const x of [6, 130, 200, 396]) if (!at(x, high)?.closest(".rq-strip, .ok-crown, .ok-band")) bare.push([x, high]);
        return { bare, strip: box(".rq-strip").top, band: band.top - box(".rq-strip").bottom, company: box(".ok-crown").height, who: Boolean(at((who.left + who.right) / 2, (who.top + who.bottom) / 2)?.closest(".rq-strip")) && who.top >= top, colours: [".rq-strip", null].map((pseudo) => getComputedStyle(document.querySelector(".rq-strip"), pseudo ? null : "::before").backgroundColor) };
      }, top);
      assert.deepEqual({ bare, strip, band, who }, { bare: [], strip: top, band: top ? 0 : company, who: true }, `with ${top} px over what is seen`);
      assert.equal(colours[1], colours[0], "what is over it is of its colour");
    }
    await keyboard(page);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".rq-strip"), "::before").height), "0px");
  });

  open("an answer is corrected with its field and its buttons in one sight", "/requests/?rol=paid", ".ok-row", async ({ page }) => {
    await page.locator(".ok-row-main", { hasText: "Texto del botón" }).first().click();
    await page.locator(".ok-panel-do").getByRole("button", { name: "Corregir" }).click();
    const own = page.locator(".ok-writes-in"), field = own.locator("textarea");
    await near(field, { send: own.getByRole("button", { name: "Aprobar con los cambios" }), out: own.getByRole("button", { name: "Cancelar" }) });
    assert.equal(await page.locator(".ok-panel-do").count(), 0, "the buttons are not twice");
    assert.ok(await field.evaluate((node) => node === document.activeElement));
    await own.getByRole("button", { name: "Cancelar" }).click();
    await page.locator(".ok-panel-do").getByRole("button", { name: "Corregir" }).click();
    await own.locator("textarea").fill("Reserva tu mesa");
    await own.getByRole("button", { name: "Aprobar con los cambios" }).click();
    // Once it is sent, one sees from its beginning how it is now.
    await page.locator(".ok-done", { hasText: "aprobada" }).waitFor();
    await whole(page, "how it is now", page.locator(".rq-ball"), 0, SEEN);
    await whole(page, "what has been approved", page.locator(".rq-card").getByText("Reserva tu mesa"), 0, SEEN);
  });

  /** Another person, in the same tab: while nobody has begun, the guide opens for each one. */
  const as = async (page, path) => { await page.goto(demo.address + path); await page.locator(".rq-guide[open]").getByRole("button", { name: "Cerrar" }).click(); };
  // The clock and the camera take a part of the page in the application installed on a phone. Only Chromium can be told how much.
  const taken = async (page, insets) => (name.startsWith("chromium") ? (await (await page.context().newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets }), insets) : {});

  open("the company, the account and the way back are seen under the strip, also where the clock takes a place of the page", "/requests/?rol=paid", ".ok-row", async ({ page }) => {
    const { top: clock = 0 } = await taken(page, { top: 62, bottom: 34 });
    /** What is seen of each part with the page moved, and the points over the end of the band where the page shows through. */
    const look = (y, parts) => page.evaluate(([y, parts]) => {
      document.querySelector(".ok-stage").style.minHeight = "2000px";
      scrollTo(0, y);
      const at = (x, y) => document.elementFromPoint(x, y), end = document.querySelector(".ok-band").getBoundingClientRect().bottom, bare = [];
      for (let high = 2; high < end; high += 4) for (const x of [6, 130, 200, 396]) if (!at(x, high)?.closest(".rq-strip, .ok-crown, .ok-band")) bare.push([x, high]);
      return { bare, parts: parts.map((one) => { const node = document.querySelector(one), { left, top, right, bottom } = node.getBoundingClientRect(), over = at((left + right) / 2, (top + bottom) / 2); return [one, Math.round(top), Boolean(over && (node.contains(over) || over.contains(node)) && !over.contains(document.body))]; }) };
    }, [y, parts]);
    const strip = clock + 44, always = [".rq-strip > p b", ".rq-strip [data-rq-open]"];
    for (const y of [0, 10, 30, 52, 60, 120, 400]) {
      const { bare, parts } = await look(y, [...always, ".ok-band-title", ...(y ? [] : [".ok-crown .ok-brand-mark", ".ok-crown .ok-brandset", ".ok-crown .ok-brand-company", ".ok-crown .ok-avatar"])]);
      assert.deepEqual(bare, [], `with ${y}, no row is seen over the band`);
      for (const [what, top, seen] of parts) assert.ok(seen && top >= (what.startsWith(".rq") ? clock : strip), `with ${y}, ${what} is seen: ${JSON.stringify(parts)}`);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator(".ok-row-main", { hasText: "Texto del botón" }).first().click();
    await page.locator(".is-request .ok-panel-title").waitFor();
    for (const y of [0, 20, 60, 300]) {
      const { bare, parts } = await look(y, [...always, "[data-ok-back]"]);
      assert.deepEqual(bare, [], `with ${y}, nothing of the request is seen over its way back`);
      for (const [what, top, seen] of parts) assert.ok(seen && top >= (what.startsWith(".rq") ? clock : strip), `with ${y}, ${what} is seen in a request: ${JSON.stringify(parts)}`);
    }
  });

  // On its side the keyboard leaves one line (work-phone.test.mjs): the field and its button are there, whatever is written.
  const SIDE = { width: 874, height: 360 }, LINE = 72;
  open("on its side, whatever is written has its field and its button in the only line that the keyboard leaves", "/requests/?rol=video&nueva=1", "[data-rq-form=new]", async ({ page, api }) => {
    await page.setViewportSize(SIDE);
    // While its keyboard comes up, Safari may forget what a form is scrolled to, whoever put it there: it is at its beginning.
    const forgets = (on) => page.evaluate((on) => {
      const own = window.ownScroll ??= Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
      Object.defineProperty(Element.prototype, "scrollTop", !on ? own : { ...own, set(to) { own.set.call(this, this.matches(".ok-writes, .ok-writes-in") ? 0 : to); } });
    }, on);
    const written = async (what, form, field) => { for (const forgotten of [false, true]) await seen(what + (forgotten ? ", forgotten" : ""), form, field, forgotten); };
    const seen = async (what, form, field, forgotten) => {
      const send = form.locator("[type=submit]");
      await forgets(forgotten);
      await field.focus();
      for (const [low, top] of [[62, 0], [62, 150], [126, 0]]) {
        await keyboard(page, low, top);
        const [own, button] = [await field.boundingBox(), await send.boundingBox()], end = top + Math.max(low, LINE);
        for (const [part, one] of [["the field", own], ["the button", button]]) assert.ok(one.y >= top && one.y + one.height <= end, `${what}: ${part} is between ${top} and ${end}: ${JSON.stringify(one)}`);
        assert.ok(own.width > 120 && own.x + own.width < button.x, `${what}: they are one beside the other: ${JSON.stringify([own, button])}`);
        for (const one of [field, send]) assert.ok(await one.evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((part) => node.contains(document.elementFromPoint(left + width / 2, top + height * part))); }), `${what}: nothing is over them`);
      }
      await keyboard(page);
      await field.blur();
    };
    const created = page.locator("[data-rq-form=new]"), reply = page.locator("[data-rq-form=reply]"), own = page.locator(".rq-write");
    await written("the subject", created, created.locator("[name=subject]"));
    await written("what is needed", created, created.locator("[name=text]"));
    await page.goto(demo.address + "/requests/?rol=video&ver=agente");
    await written("what is said to one's agent", own, own.locator("textarea"));
    await as(page, "/requests/?rol=paid");
    const { items } = (await api("/api/requests/v1/board")).body, ready = items.find((one) => one.next_action === "approve");
    await page.goto(demo.address + "/requests/?item=" + ready.id);
    await page.locator(".ok-panel-do").getByRole("button", { name: "Corregir" }).click();
    await written("what is corrected", reply, reply.locator("textarea"));
    await written("where it comes from", reply, reply.locator("[name=source]"));
    // A field of the page has no form of its own, and the strip leaves it the line.
    await page.goto(demo.address + "/requests/?ver=respondidas");
    const search = page.locator(".ok-filter input");
    await search.focus();
    await keyboard(page, 62, 0);
    await search.evaluate((node) => node.scrollIntoView({ block: "start" }));
    assert.ok(await search.evaluate((node) => { const { left, top, width, height } = node.getBoundingClientRect(); return node === document.elementFromPoint(left + width / 2, top + height / 2); }), "nothing is over what is searched for");
    await keyboard(page);
  });

  open("on its side, the bar is not over what is open nor over its way back", "/requests/?rol=paid", ".ok-row", async ({ page }) => {
    const { left: edge = 0 } = await taken(page, { left: 47, right: 47, bottom: 21 });
    for (const width of [664, 719]) {
      await page.setViewportSize({ width, height: 390 });
      for (const [what, path, row, stays] of [["a request", "/requests/", ".ok-row-main", false], ["a to-do", "/next/", ".ok-row-main", false], ["a client", "/next/clientes/", ".ok-client a", true]]) {
        await page.goto(demo.address + path);
        await page.locator(row).first().click();
        await page.locator(".ok-panel-title").first().waitFor();
        for (const y of [0, 150]) {
          const { bar, from, back, named, wide } = await page.evaluate((y) => {
            document.querySelector(".ok-stage").style.minHeight = "2000px";
            scrollTo(0, y);
            const box = (one) => document.querySelector(one).getBoundingClientRect(), way = box("[data-ok-back]");
            return { bar: box(".ok-bar").right, from: Math.min(way.left, box(".ok-panel-title").left), back: Boolean(document.elementFromPoint((way.left + way.right) / 2, (way.top + way.bottom) / 2)?.closest("[data-ok-back]")), named: box(".ok-panel-title").top >= box(".ok-band").bottom, wide: document.documentElement.scrollWidth - innerWidth };
          }, y);
          assert.equal(bar > 0, stays, `${what}, ${width} px: whether the bar stays`);
          assert.ok(back, `${what}, ${width} px, with ${y}: nothing is over the way back`);
          assert.ok(!stays || named, `${what}, ${width} px, with ${y}: the band is not over whose page it is`);
          assert.ok(from >= (bar || edge) && from <= (bar || edge) + 24, `${what}, ${width} px: it begins at ${from}, and the bar ends at ${bar}`);
          assert.ok(wide <= 0, `${what}, ${width} px: nothing goes out at the side`);
        }
      }
    }
  });

  // Safari gives the place of its address the colour of the page, and never the one of what is over it.
  open("the guide is the page while it is open, and when it closes the strip and the page are as they were", "/requests/?rol=paid", ".ok-row", async ({ page }) => {
    const guide = page.locator(".rq-guide"), look = () => page.evaluate(() => {
      const box = document.querySelector(".rq-guide"), colour = (node) => getComputedStyle(node).backgroundColor;
      return { open: box.open, over: box.matches(":modal"), place: getComputedStyle(box).position, others: [...document.body.children].filter((node) => node !== box && node.getClientRects().length).length,
        colours: new Set([document.documentElement, document.body, box].map(colour)).size, whole: box.getBoundingClientRect().height >= innerHeight && document.documentElement.scrollHeight === Math.round(box.getBoundingClientRect().height), wide: document.documentElement.scrollWidth - innerWidth };
    });
    const isPage = { open: true, over: false, place: "static", others: 0, colours: 1, whole: true, wide: 0 };
    const focused = () => page.evaluate(() => document.activeElement?.matches("[data-rq-open]"));
    // As a finger does it. The click of the engine moves the page first, because what is at the top is under its scroll-padding.
    const press = () => page.locator(".rq-strip [data-rq-open]").evaluate((node) => node.click());
    await page.evaluate(() => { document.querySelector(".ok-stage").style.minHeight = "2000px"; scrollTo(0, 260); });
    for (const [mode, how] of [["light", "Cerrar"], ["dark", "Escape"]]) {
      await page.evaluate((mode) => { document.documentElement.dataset.okMode = mode; }, mode);
      await press();
      assert.deepEqual(await look(), isPage, mode);
      assert.equal(await page.evaluate(() => scrollY), 0, "it is read from its beginning");
      assert.equal(await page.evaluate(() => document.activeElement?.id), "rq-guide-title");
      // It moves as a page does, and its way out stays.
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await whole(page, "the way out", guide.getByRole("button", { name: "Cerrar" }), 0, 60);
      assert.ok(await guide.evaluate((node) => Math.abs(node.getBoundingClientRect().bottom - innerHeight) <= 1), "it ends where the page ends");
      if (how === "Escape") await page.keyboard.press(how); else await guide.getByRole("button", { name: how }).click();
      assert.deepEqual(await page.evaluate(() => [document.querySelector(".rq-guide").open, scrollY, document.querySelectorAll(".ok-row").length > 0]), [false, 260, true], `closed with ${how}, the page is where it was`);
      assert.ok(await focused(), "and the focus on what opens it");
      assert.ok(await page.locator(".rq-strip").isVisible());
    }
    // Over a form that takes the whole screen it moves as well, and turning the phone does not close it.
    await page.goto(demo.address + "/requests/?nueva=1");
    await page.locator("[data-rq-form=new] [name=subject]").fill("Medio escrito");
    await press();
    assert.deepEqual(await look(), isPage, "over a form");
    await page.evaluate(() => scrollTo(0, 200));
    assert.equal(await page.evaluate(() => scrollY), 200);
    await page.setViewportSize({ width: 874, height: 330 });
    assert.deepEqual(await look(), isPage, "on its side");
    await page.setViewportSize(PAGE);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("[data-rq-form=new] [name=subject]").inputValue(), "Medio escrito", "Escape closes the guide, and only it");
    // On a wide screen it is a window over the page.
    await page.setViewportSize({ width: 1280, height: 800 });
    await press();
    const { over, place, others } = await look();
    assert.deepEqual([over, place, others > 0], [true, "fixed", true]);
    // If the screen changes with it open, it goes on open as it has to be there.
    await page.setViewportSize(PAGE);
    await page.waitForFunction(() => document.querySelector(".rq-guide[open]:not(:modal)"));
    assert.deepEqual(await look(), isPage, "from wide to narrow");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".rq-guide[open]").count(), 0);
  });

  // With its address in sight, Safari leaves some 330 px to a phone on its side, and the five entries of the bar need them all.
  open("on its side, the strip is two buttons in the line of the company and covers nothing", "/requests/?rol=paid", ".ok-row", async ({ page }) => {
    await taken(page, { left: 62, right: 62, bottom: 20 });
    /** What is not seen whole of the bar, of the line of the company or of the way back, and where the strip is. */
    const look = () => page.evaluate(() => {
      const shown = (one) => [...document.querySelectorAll(one)].filter((node) => node.getClientRects().length && getComputedStyle(node).visibility === "visible"), hidden = [], strip = document.querySelector(".rq-strip"), own = strip.getBoundingClientRect();
      const parts = [...shown(".ok-bar .ok-ic"), ...shown(".ok-bar a > span"), ...shown(".ok-crown .ok-brand-mark, .ok-crown .ok-brandset, .ok-crown .ok-brand-company, .ok-crown .ok-avatar"), ...shown("[data-ok-back]"), ...shown(".ok-band-end .ok-btn"), ...shown(".rq-strip :is(a, button)")];
      for (const node of parts) {
        const { left, top, right, bottom } = node.getBoundingClientRect(), mine = node.closest(".rq-strip");
        for (const [x, y] of [[(left + right) / 2, top + 1], [(left + right) / 2, bottom - 1], [left + 1, (top + bottom) / 2], [right - 1, (top + bottom) / 2]]) {
          const over = document.elementFromPoint(x, y);
          if (top < 0 || bottom > innerHeight || right > innerWidth || !over || (mine ? !mine.contains(over) : over.closest(".rq-strip"))) hidden.push([node.closest("[class]").className?.baseVal ?? node.closest("[class]").className, node.textContent.trim().slice(0, 20), Math.round(x), Math.round(y)]);
        }
      }
      return { hidden, bar: shown(".ok-bar a").length, buttons: shown(".rq-strip :is(a, button)").map((node) => node.textContent), line: own.top >= 0 && own.bottom <= 48, wide: document.documentElement.scrollWidth - innerWidth };
    });
    for (const [width, height] of [[874, 330], [874, 390], [750, 320], [667, 331]]) {
      await page.setViewportSize({ width, height });
      for (const [what, path, open, bar] of [["the list", "/requests/", null, 5], ["the answers", "/requests/?ver=respondidas", null, 5], ["Inicio", "/next/", null, 5], ["a request", "/requests/", ".ok-row-main", 0], ["a client", "/next/clientes/", ".ok-client a", 5]]) {
        await page.goto(demo.address + path);
        await page.locator(open ?? ".ok-row").first().waitFor();
        if (open) { await page.locator(open).first().click(); await page.locator(".ok-panel-title").first().waitFor(); }
        await page.locator(".rq-next").waitFor();
        await page.evaluate(() => scrollTo(0, 0));
        assert.deepEqual(await look(), { hidden: [], bar: width < 720 ? bar : 5, buttons: ["Ahora, Lucía", "Guía"], line: true, wide: 0 }, `${what}, ${width} x ${height}`);
      }
    }
    // The guide opens from there, and says who one is.
    await page.locator(".rq-strip [data-rq-open]").click();
    await page.locator(".rq-guide[open]").getByText("Eres tú").waitFor();
    await page.locator(".rq-guide").getByRole("button", { name: "Cerrar" }).click();
    // With letters of twice the size there are half as many rem across, as here: only the guide fits, and the next step is in it.
    await page.setViewportSize({ width: 568, height: 320 });
    const { hidden, buttons, wide } = await look();
    assert.deepEqual({ hidden, buttons, wide }, { hidden: [], buttons: ["Guía"], wide: 0 });
  });

  open("a number and its sign are on the same line at any width, whoever wrote them", "/requests/?rol=paid", ".ok-row", async ({ page, api }) => {
    const { items } = (await api("/api/requests/v1/board")).body, ready = items.find((one) => one.next_action === "approve"), text = "No: los 239 € son de la semana pasada. Hoy son 249 € en total, un 4 % más, para una cama de 150 cm y 2 noches.";
    await api("/api/requests/v1/person", "POST", { action: "approve", id: ready.id, draft_id: ready.draft.id, text, source: "Ficha · 249 €" });
    assert.equal((await api("/api/requests/v1/board")).body.items.find((one) => one.id === ready.id).answer.text, text, "what is kept is what was written");
    // What the browser paints: how many numbers have their sign on another line, and how many there are.
    const parted = (plain) => page.evaluate((plain) => {
      let all = 0, apart = 0;
      const walk = document.createTreeWalker(document.querySelector(".ok-panel"), NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        if (plain) walk.currentNode.data = walk.currentNode.data.replaceAll("\u00a0", " ");
        for (const { index, 0: { length } } of walk.currentNode.data.matchAll(/\d\s(?:€|%|cm)/g)) {
          const top = (at) => { const range = document.createRange(); range.setStart(walk.currentNode, at); range.setEnd(walk.currentNode, at + 1); return range.getBoundingClientRect().top; };
          all++;
          if (Math.abs(top(index) - top(index + length - 1)) > 4) apart++;
        }
      }
      return { all, apart };
    }, plain);
    const across = async (plain) => { let all = 0, apart = 0; for (let width = 320; width <= 430; width += 5) { await page.setViewportSize({ width, height: 718 }); const now = await parted(plain); all = now.all; apart += now.apart; } return { all, apart }; };
    for (const [where, path] of [["the request", "/requests/?item=" + ready.id], ["Inicio", "/next/?rol=video"]]) {
      await (where === "Inicio" ? as(page, path) : page.goto(demo.address + path));
      if (where === "Inicio") await page.locator(".ok-row-main", { hasText: "Texto del botón" }).first().click();
      await page.locator(".ok-panel").getByText("en total").first().waitFor();
      const now = await across(false);
      assert.ok(now.all >= 3 && now.apart === 0, `${where}: ${JSON.stringify(now)}`);
      assert.ok((await across(true)).apart > 0, `${where}: with an ordinary space some would be parted, so this can fail`);
    }
  });

  open("each answer that is kept says what it is about", "/requests/?rol=video&ver=respondidas", ".ok-row", async ({ page }) => {
    const names = await page.locator(".ok-row-main > b").allInnerTexts();
    assert.ok(names.length > 1 && names.every((name) => name.trim()), JSON.stringify(names));
    await page.locator(".ok-row-main").first().click();
    assert.equal(await page.locator(".ok-panel-title").innerText(), names[0]);
  });

  open("what is written to one's agent has its button in the same sight", "/requests/?rol=video&ver=agente", ".rq-write", async ({ page }) => {
    const own = page.locator(".rq-write");
    await near(own.locator("textarea"), { send: own.getByRole("button", { name: "Enviar" }) });
  });

  open("what the agent says is in front when it ends, and what it says later too", "/requests/?rol=video&ver=agente", ".rq-write", async ({ page, api }) => {
    const root = "/api/requests/v1/", foot = async () => (await page.locator(".ok-bar, [data-ok-menu-bar]").first().boundingBox().catch(() => null))?.y ?? PAGE.height - 64;
    const first = async (what) => { const box = await page.locator(".rq-turns > li:first-child .rq-answer").first().boundingBox(), end = await foot(); assert.ok(box.y > 0 && box.y + 120 < end, `${what} begins well inside: ${JSON.stringify(box)} of ${end}`); };
    const write = async (text) => { await page.locator(".rq-write textarea").fill(text); await page.locator(".rq-write").getByRole("button", { name: "Enviar" }).click(); };
    // In doubt it asks nobody: what is near is there, and one press away, with the way to ask whether it still holds.
    await write("a cuanto sale salina");
    const shown = page.locator(".rq-turns > li:first-child .rq-offer a").first();
    await shown.waitFor();
    assert.equal(await page.locator(".rq-write").count(), 0, "the form leaves its place");
    await first("what is near");
    assert.match(await page.locator(".rq-answer").innerText(), /239.€/);
    assert.equal(await shown.innerText(), change.subject);
    assert.ok((await shown.boundingBox()).height >= 44, "a finger can press it");
    await shown.click();
    await page.getByRole("button", { name: "Preguntar si sigue valiendo" }).waitFor();
    assert.equal(await page.locator(".ok-panel-title").innerText(), change.subject);
    await page.goBack();
    await page.locator(".rq-agent-top").getByRole("button", { name: "Escribirle" }).click();
    await write(agents.errands.change);
    await page.locator(".rq-turns > li:first-child .rq-answer", { hasText: "Se lo he preguntado" }).waitFor();
    await first("what it says");
    const { items } = (await api(root + "board")).body, { id } = items.find((one) => !one.sample && one.previous_id === change.id);
    await page.goto(demo.address + "/requests/?rol=paid");
    await page.waitForFunction(async (to) => (await (await fetch(to)).json()).item.state === "waiting", root + "threads/" + id);
    const { item } = (await api(root + "threads/" + id)).body;
    assert.equal((await api(root + "person", "POST", { action: "approve", id, draft_id: item.draft.id, replaces: change.id })).status, 200);
    await page.goto(demo.address + "/requests/?rol=video&ver=agente");
    await page.locator(".rq-turns > li:first-child .rq-answer", { hasText: "249" }).first().waitFor();
    await first("what has just arrived");
    assert.match(await page.locator(".rq-turns > li:first-child .rq-answer").first().innerText(), /249/);
    // Writing again is one press away, and so is leaving it.
    const again = page.locator(".rq-agent-top").getByRole("button", { name: "Escribirle" });
    await again.click();
    await near(page.locator(".rq-write textarea"), { send: page.locator(".rq-write").getByRole("button", { name: "Enviar" }) });
    await page.locator(".rq-agent-top").getByRole("button", { name: "Cancelar" }).click();
    await again.waitFor();
    // The guide opens it to write, and empty: the case has already begun.
    await page.goto(demo.address + "/requests/step/write");
    await page.locator(".rq-write textarea").waitFor();
    assert.equal(await page.locator(".rq-write textarea").inputValue(), "");
  });
});

// As long as the ones that a real agent has written about this case.
const LONG = "No. Según la versión 2 de la ficha, en el apartado de precio, hoy la escapada Salina cuesta 249 € para dos personas, con dos noches y desayuno. Antes de publicar el carrusel, sustituid los 239 € por 249 €.";
for (const { name, wide, launch, context } of browsers(["phone", "computer"])) describe(`who approves, ${name}`, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const size = wide ? { width: 1440, height: 720 } : PAGE;
  test("has in one sight what they approve, what it takes the place of and the button", (t) => openOn(t, { browser, context: { ...context, viewport: size }, origin: demo.address, path: "/requests/?rol=video", ready: ".rq-guide[open]" }, async ({ page, api }) => {
    const root = "/api/requests/v1/", post = async (path, body) => { const answer = await api(root + path, "POST", body); assert.equal(answer.status, 200, path); return answer.body; };
    // The acted agent is off, so that here it is the test who writes the answer of the agent.
    await post("demo", { restart: true });
    await post("demo", { area: "paid", mode: "off" });
    const saved = (await api(root + "threads/" + change.id)).body.item, ask = { action: "ask", client_id: saved.client_id, to: "paid" };
    const asked = {
      price: [await post("person", { ...ask, kind: "question", subject: saved.subject, text: "Lo voy a usar hoy. ¿Sigue valiendo?", previous_id: change.id }), LONG, change.source, "Aprobar"],
      order: [await post("person", { ...ask, kind: "assignment", subject: order.subject, text: order.text }), order.reply, order.source, "Aprobar la respuesta"],
    };
    // What came with the example is approved in the same place, and nobody takes it for the work of an agent.
    const sample = async () => ({ item: (await api(root + "board")).body.items.find((one) => one.sample && one.next_action === "approve") });
    for (const [{ item }, text, source] of Object.values(asked)) assert.equal((await fetch(demo.address + root + "agent", { method: "POST", headers: { authorization: "Bearer " + demo.agents.paid, "content-type": "application/json" }, body: JSON.stringify({ action: "answer", id: item.id, text, source }) })).status, 200);
    await page.goto(demo.address + "/requests/?rol=paid");
    const ready = await sample();
    asked.example = [ready, ready.item.draft.text, ready.item.draft.source, "Aprobar"];
    for (const [what, [{ item }, text, , label]] of Object.entries(asked)) {
      await page.goto(demo.address + "/requests/?item=" + item.id);
      await page.locator(".ok-panel-title", { hasText: item.subject }).waitFor();
      const card = page.locator("[data-proposal]"), approve = page.locator(".ok-panel-do").getByRole("button", { name: label, exact: true });
      await card.waitFor();
      const from = await page.evaluate(() => document.querySelector(".rq-strip").getBoundingClientRect().bottom), button = await approve.boundingBox(), to = wide ? size.height : button.y;
      const parts = { "what is approved": card.getByText(text, { exact: true }), ...(what === "price" && { "what it takes the place of": card.getByText(change.previous, { exact: true }), "saying that it still holds": card.getByRole("button", { name: "Esto sigue valiendo" }), "saying that it is another thing": card.getByRole("button", { name: "Aprobar sin sustituirla" }) }) };
      for (const [part, one] of Object.entries(parts)) { const box = await one.boundingBox(); assert.ok(box && box.y >= from && box.y + box.height <= to, `${what}: ${part} is seen without moving the page: ${JSON.stringify(box)} between ${from} and ${to}`); }
      assert.ok(button.y >= from && button.y + button.height <= size.height, `${what}: the button is seen`);
      const by = { example: ["Esta respuesta es de ejemplo", "De ejemplo"] }[what] ?? ["Tu agente ha preparado", null];
      assert.ok((await card.locator("h3").innerText()).startsWith(by[0]), `${what}: ${await card.locator("h3").innerText()}`);
      if (by[1]) assert.ok(await page.locator(".rq-line", { hasText: "ha preparado una respuesta" }).getByText(by[1], { exact: true }).isVisible(), `${what}: the thread says it too`);
      assert.equal(await page.getByText(text, { exact: true }).count(), 1, "it is not read twice");
      assert.equal(await card.getByRole("button", { name: "Aprobar sin sustituirla" }).count(), what === "price" ? 1 : 0, "nobody is asked what an order does to the price");
    }
    // Corrected and approved as another thing: both stay, and nobody is told that the price has changed.
    const { item } = asked.price[0];
    await page.goto(demo.address + "/requests/?item=" + item.id);
    await page.locator(".ok-panel-do").getByRole("button", { name: "Corregir" }).click();
    await page.locator("[data-rq-form=reply] textarea").fill("Eso es otra cosa.");
    await page.locator("[data-proposal]").getByRole("button", { name: "Aprobar sin sustituirla" }).click();
    await page.locator(".ok-done", { hasText: "Se quedan las dos" }).waitFor();
    await page.locator(".rq-card", { hasText: "Eso es otra cosa." }).waitFor();
    const { items } = (await api(root + "board")).body, holds = (id) => { const { answer } = items.find((one) => one.id === id); return [answer.text, answer.holds_today]; };
    assert.deepEqual([holds(change.id), holds(item.id)], [[change.previous, null], ["Eso es otra cosa.", true]]);
    // Answered by hand, the same can be said.
    await post("demo", { restart: true });
    await post("demo", { area: "paid", mode: "off" });
    await page.goto(demo.address + "/requests/?rol=video");
    const { item: other } = await post("person", { ...ask, kind: "question", subject: "¿Quedan habitaciones?", text: "¿Cuántas?", previous_id: change.id });
    await page.goto(demo.address + "/requests/?rol=paid");
    await page.goto(demo.address + "/requests/?item=" + other.id);
    await page.locator(".ok-panel-do").getByRole("button", { name: "Contestar" }).click();
    await page.locator("[data-rq-form=reply] textarea").fill("Cuatro.");
    await page.locator("[data-rq-form=reply] input[name=source]").fill("Reservas");
    await page.getByRole("button", { name: "Contestar sin sustituirla" }).click();
    await page.locator(".ok-done", { hasText: "Se quedan las dos" }).waitFor();
    await post("demo", { restart: true });
  }));
});
