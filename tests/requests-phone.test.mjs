// Peticiones on an iPhone: what is written and the button that sends it are seen together with the keyboard open, and who
// one is stays in sight until then. The sizes are the measured ones of tests/work-phone.test.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import { startRequests } from "../deploy/example/requests/start.mjs";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";

const { change, order } = JSON.parse(await readFile(new URL("../deploy/example/requests/agency.json", import.meta.url)));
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
    for (const size of [PAGE, { width: 750, height: 342 }]) {
      await page.setViewportSize(size);
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-ok-keyboard"));
      const box = await page.locator(".rq-strip").boundingBox(), form = await page.locator(".ok-writes").boundingBox(), painted = () => page.screenshot({ clip: box, animations: "disabled" });
      assert.deepEqual([box.y, box.width, form.y, form.y + form.height], [0, size.width, box.height, size.height], "one ends where the other begins");
      const now = await painted();
      await page.evaluate(() => { document.querySelector(".ok-writes").style.visibility = "hidden"; });
      assert.ok(now.equals(await painted()), `nothing is painted over the strip: ${JSON.stringify(size)}`);
      await page.evaluate(() => { document.querySelector(".ok-writes").style.visibility = ""; });
    }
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
    await page.locator(".rq-write textarea").fill("Esta tarde mando a imprenta los carteles de la escapada Salina, con 239 € en grande. ¿Los dejo así o hay que cambiar algo antes?");
    await page.locator(".rq-write").getByRole("button", { name: "Enviar" }).click();
    await page.locator(".rq-answer").waitFor();
    assert.equal(await page.locator(".rq-write").count(), 0, "the form leaves its place");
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
