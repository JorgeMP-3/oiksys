// What an agent prepared, in Inicio on a phone: every answer is in sight over the menu of the foot, with one thing waiting (Inicio shows it without opening it) and with several. With OIKSYS_SHOTS, a folder, it leaves pictures.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { opened } from "../test-support/mail-agency.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), shots = process.env.OIKSYS_SHOTS;
const SIZES = [[360, 640], [390, 844], [430, 932], [768, 1024], [844, 390]], AT = "2026-12-30T10:00:00.000Z", LONG = Array.from({ length: 30 }, (_, n) => `Línea ${n + 1} de lo que se lee antes de decir que sí.`).join("\n");
const things = (...titles) => titles.map((title) => ({ title, who: [], due: null, labels: [] })), alone = (own) => ({ client: null, things: 1, without: [], text: LONG, ...own });
const reply = { from: "marta@tejado.test", to: "luis@sol.test", received_at: AT, check: "unknown", ready: true, answered: null, answered_at: null }, client = { id: "c1", name: "Obrador Lumbre" };
const asked = { id: "6f1c0f0e-0b5f-4a7e-9f43-2f6d3a1c9b10", from: "Google", title: "¿Permitir que OikSys use send_message?", text: "Re: El cartel\nluis@sol.test", choices: [["ALLOW_ONCE", "Permitir una vez"], ["ALLOW_TOOL_ALWAYS", "Permitir siempre esta herramienta"], ["DENY_ONCE", "No permitir"]].map(([id, label]) => ({ id, label, denies: id === "DENY_ONCE" })) };
/** What each kind waits with, and what its person can press. */
const KINDS = {
  question: [{ operation: "mail.reply@1", subject: "Re: El cartel", leaves: null, parts: [alone({ reply, items: things("Re: El cartel"), question: asked })] }, ["Permitir una vez", "Permitir siempre esta herramienta", "No permitir"]],
  reply: [{ operation: "mail.reply@1", subject: "Re: El cartel", leaves: null, parts: [alone({ reply, items: things("Re: El cartel") })] }, ["Enviar respuesta", "Descartar"]],
  letter: [{ operation: "mail.write@1", subject: "Fotos", leaves: null, parts: [alone({ items: things("ines@lumbre.test"), letter: { from: "marta@tejado.test", to: "ines@lumbre.test", contact: { name: "Inés Lumbre", role: null, client }, wrote: null, ready: true, why: null } })] }, ["Enviar correo", "Descartar"]],
  message: [{ operation: "canales.say@1", subject: "Obrador Lumbre", leaves: "Canales", parts: [alone({ items: things("Obrador Lumbre"), message: { program: "Canales", account: "marta", place: "Canal", where: "Obrador Lumbre", everybody: [] } })] }, ["Enviar mensaje", "Descartar"]],
  task: [{ operation: "plane-tasks.give@1", subject: "Enviar el presupuesto", leaves: "Plane", words: { title: 255, text: 3000 }, parts: [{ ...alone({ items: [{ title: "Enviar el presupuesto", who: [{ name: "Luis", id: null, photo: null }], due: "2027-01-08", labels: [] }] }), client }] }, ["Poner la tarea", "Descartar"]],
  list: [{ operation: "plane-tasks.copy@1", subject: "Cartel", leaves: "Plane", parts: [{ ...alone({ things: 12, items: things(...Array.from({ length: 12 }, (_, n) => `Tarea ${n + 1}`)) }), client }] }, ["Crear las 12 tareas", "Descartar"]],
};
const one = (kind, n) => ({ id: `l${n}`, purpose: "x", program: "Claude Code", verified: true, at: AT, state: "prepared", undo: false, seen: "s1", ...KINDS[kind][0] });

for (const { name, wide, launch, context } of browsers(["phone"])) test(`every answer to what an agent prepared is in sight over the menu of a phone: ${name}`, { skip: !launch || wide, timeout: 110_000 }, async (t) => {
  const { address } = await opened(t, start), browser = await launch(), hidden = [];
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    const place = page.url();
    let list = [];
    await page.route("**/api/bff/v1/proposals", (route) => route.fulfill({ json: { proposals: list } }));
    /** The answers that cannot be seen or pressed, at each size, wherever the page has gone down to. */
    const look = async (what, labels, sizes = SIZES) => {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        hidden.push(...await page.evaluate(async ([those, where]) => {
          const out = [];
          for (const down of [0, 0.5, 1]) {
            scrollTo(0, down * document.documentElement.scrollHeight);
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            for (const label of those) {
              const button = [...document.querySelectorAll(".ok-panel.is-changes button")].find((one) => one.textContent.trim().startsWith(label)), { left, top, width: w, height: h } = button?.getBoundingClientRect() ?? {};
              if (!button || top < 0 || top + h > innerHeight || ![0.1, 0.9].every((at) => button.contains(document.elementFromPoint(left + w / 2, top + h * at)))) out.push(`${where}, ${down}: ${label}`);
            }
          }
          return out;
        }, [labels, `${what}, ${width}`]));
        if (shots) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${shots}/foot-${what.replace(", ", "-")}-${width}.png` }); }
      }
    };
    const open = async (given, key = null) => {
      list = given;
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(place);
      if (key) await page.locator(`[data-key="changes:${key}"] .ok-row-main`).click();
    }, panel = page.locator(".ok-panel.is-changes"), ready = (kind) => panel.getByRole("button", { name: KINDS[kind][1][0] }).waitFor();
    for (const kind of Object.keys(KINDS)) for (const many of [false, true]) {
      await open(many ? [one(kind, 1), one(kind, 2)] : [one(kind, 1)], many && "l2");
      await ready(kind);
      await look(`${kind}, ${many ? "several" : "one"}`, KINDS[kind][1]);
    }
    // What has just been put off says so at the foot, and the one that comes in its place is answered over it.
    await open([one("list", 1), one("question", 2)], "l1");
    await panel.getByRole("button", { name: "Más tarde" }).click();
    await page.locator(".ok-choices-list button").filter({ hasText: "Mañana" }).click();
    await ready("question");
    await page.locator(".ok-done").waitFor();
    await look("question, after", KINDS.question[1], [[390, 844], [768, 1024]]);
  });
  assert.deepEqual(hidden, []);
});
