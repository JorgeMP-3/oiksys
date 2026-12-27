// Citas in a company just installed, with the real portal: what somebody reads when the answer to «Guardar cita» is lost, what
// they read before the company has any client, and which day is today for a phone that is far away.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithAppointments, firstDay } from "../test-support/company-with-appointments.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithAppointments({ after }), TODAY = "2026-12-28", LIST = "**/api/citas/v1/lista";
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
const all = (action, app = "appointments") => ({ kind: "rol", role: "member", app, action, clients: "*" });

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use, more = {}) => test(title, { timeout: 120_000 }, async (t) => {
      const company = await start({ day: () => TODAY });
      t.after(company.close);
      await openOn(t, { browser, context: { ...context, ...more }, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
        const { page, origin, api } = tools, enter = async (who, path) => { await page.goto(`${origin}/__entrar?quien=${who}`); await page.goto(origin + path); };
        await use({ ...tools, company, enter, ...await firstDay(api) });
      });
    });

    const week = (page) => page.locator(".cit-day li"), box = (page) => page.getByRole("dialog"), note = (page) => page.locator(".cit > .ok-alert");
    /** The other person, with a client and everything they need in Citas, writing an appointment at nine. */
    async function writing({ page, client, put, enter }) {
      await client("Coral del Puerto");
      await put([all("leer"), all("editar"), all("llegada"), all("leer", "clientes")]);
      await enter("empleado", "/citas/");
      await write(page, "09:00");
    }
    async function write(page, time) {
      await page.getByRole("button", { name: "Nueva cita" }).click();
      await page.getByLabel("Quién viene").selectOption({ label: "Coral del Puerto" });
      await page.getByLabel("Día").fill(TODAY);
      await page.getByLabel("Hora").fill(time);
      await page.getByLabel("Para qué").fill("Primera clase");
    }
    /** From now on, `lost(route)` says what happens to each request that saves; undefined, nothing. */
    const losing = (page, lost) => page.route(LIST, async (route) => { if (route.request().method() !== "POST" || await lost(route) === undefined) await route.fallback(); });
    // The server does what it was asked, and nobody is told.
    const unheard = async (route) => { await route.fetch(); await route.abort(); return true; };
    const save = (page) => box(page).getByRole("button", { name: "Guardar cita" }).click();
    const kept = (company) => company.visits.list({ from: TODAY, reads: { has: () => true }, can: { edit: new Set(), arrive: new Set() }, person: "" }).items.map(({ time }) => time);

    open("an answer that is lost once is asked for again, and there is one appointment", async ({ page, company, ...more }) => {
      await writing({ page, ...more });
      let times = 0;
      await losing(page, (route) => (++times === 1 ? unheard(route) : undefined));
      await save(page);
      await page.locator(".cit-day li[aria-current]").waitFor();
      assert.match(await said(week(page)), /^09:00 Coral del Puerto Primera clase/);
      assert.deepEqual([times, kept(company), await box(page).count(), await note(page).isVisible()], [2, ["09:00"], 0, false]);
    });

    open("while nobody knows whether it was saved nothing else can be written, and whoever closes reads how it is", async ({ page, company, focused, ...more }) => {
      await writing({ page, ...more });
      let down = true;
      await losing(page, (route) => (down ? unheard(route) : undefined));
      await save(page);
      await box(page).getByText(/no se sabe si la cita se ha guardado/).waitFor();
      assert.equal(await box(page).getByText("Prueba otra vez").count(), 0);
      for (const label of ["Quién viene", "Día", "Hora", "Para qué"]) assert.equal(await page.getByLabel(label).isDisabled(), true, label);
      assert.match(await focused(), /is-primary/, "the focus stays in the dialog");
      // Asked again and lost again, it says the same.
      await box(page).getByRole("button", { name: "Reintentar" }).click();
      await box(page).getByRole("button", { name: "Guardando…" }).waitFor();
      await box(page).getByText(/no se sabe si la cita se ha guardado/).waitFor();
      await box(page).getByRole("button", { name: "Cerrar" }).click();
      await note(page).getByText("La cita está guardada. Ya ves cómo ha quedado.").waitFor();
      assert.match(await said(week(page)), /^09:00 Coral del Puerto Primera clase/);
      down = false;
      await write(page, "10:00");
      await save(page);
      await week(page).getByText("10:00").waitFor();
      assert.deepEqual(kept(company), ["09:00", "10:00"]);
    });

    open("whoever closes before the answer comes cannot write it twice: another is not begun until it is known", async ({ page, company, ...more }) => {
      await writing({ page, ...more });
      let times = 0, release;
      const held = new Promise((done) => { release = done; }), again = page.getByRole("button", { name: "Nueva cita" });
      await losing(page, async (route) => { if (++times > 1) return undefined; await held; return unheard(route); });
      await save(page);
      await box(page).getByRole("button", { name: "Cerrar" }).click();
      await note(page).getByText("Guardando la cita…").waitFor();
      assert.deepEqual([await box(page).count(), await again.count()], [0, 0]);
      release();
      await note(page).getByText("La cita está guardada. Ya ves cómo ha quedado.").waitFor();
      await again.waitFor();
      assert.deepEqual([times, kept(company)], [2, ["09:00"]]);
    });

    open("whoever leaves the page without knowing reads it when they come back, once", async ({ page, company, origin, ...more }) => {
      await writing({ page, ...more });
      await losing(page, unheard);
      await save(page);
      await box(page).getByText(/no se sabe si la cita se ha guardado/).waitFor();
      await page.goto(origin + "/next/");
      await page.goto(origin + "/citas/");
      await note(page).getByText("La cita está guardada. Ya ves cómo ha quedado.").waitFor();
      assert.deepEqual([kept(company), await page.locator(".cit-day li[aria-current]").count()], [["09:00"], 1]);
      await page.reload();
      await week(page).waitFor();
      assert.equal(await note(page).isVisible(), false);
    });

    open("what never arrived is said not to be there, also when the list cannot be read at first", async ({ page, company, ...more }) => {
      await writing({ page, ...more });
      await losing(page, async (route) => { await route.abort(); return true; });
      await save(page);
      await box(page).getByText(/no se sabe si la cita se ha guardado/).waitFor();
      let down = true;
      await page.route("**/api/citas/v1/lista?*", (route) => (down ? route.abort() : route.fallback()));
      await page.keyboard.press("Escape");
      await page.getByText("No se sabe si se ha guardado y no se han podido leer las citas.").waitFor();
      down = false;
      await page.getByRole("button", { name: "Reintentar" }).click();
      await note(page).getByText("Esa cita no está apuntada.").waitFor();
      assert.deepEqual([kept(company), await week(page).count()], [[], 0]);
    });

    open("an appointment that somebody else cancelled meanwhile does not come back, and it is said", async ({ page, company, ...more }) => {
      await writing({ page, ...more });
      let times = 0;
      await losing(page, async (route) => {
        if (++times > 1) return undefined;
        await unheard(route);
        const { id } = route.request().postDataJSON();
        company.visits.cancel({ id, revision: 0 });
        return true;
      });
      await save(page);
      await note(page).getByText("La cita se guardó y después alguien la anuló. Ya no está.").waitFor();
      assert.deepEqual([times, kept(company), await week(page).count(), await box(page).count()], [2, [], 0, 0]);
    });

    open("whoever may see appointments before there is a client reads what is missing and what they can do; whoever may not reads nothing of it", async ({ page, client, put, enter, api, origin }) => {
      const waits = page.locator(".cit .ok-state"), denied = async (who) => { await enter(who, "/citas/"); await page.waitForURL("**/_shell/sin-acceso/appointments/"); assert.doesNotMatch(await page.locator("main").innerText(), /client|agenda|citas de/i); };
      const asks = async (path) => (await api("/api/citas/v1/" + path)).status;
      await denied("empleado");
      assert.deepEqual([await asks("lista"), await asks("inicio"), await asks("cliente?client=cl_1")], [403, 403, 403]);

      await enter("dueno", "/next/");
      await put([all("leer"), { ...all("leer"), role: "admin" }]);
      await page.goto(origin + "/citas/");
      await waits.waitFor();
      assert.match(await said(waits), /^Primero hace falta un cliente .* no hay ninguno en activo\. Regístralo en Clientes y vuelve a Citas\. Ir a Clientes$/);
      assert.equal(await waits.getByRole("link").getAttribute("href"), "/next/clientes/");
      await enter("empleado", "/citas/");
      await waits.getByText("Pide a Lucía Roble que lo registre").waitFor();
      assert.equal(await waits.getByRole("link").count(), 0);
      const { status, body } = await api("/api/citas/v1/inicio");
      assert.deepEqual([status, body], [200, { schema_version: "oiksys-work.v1", items: [] }]);

      // One that they see, and then none: what is said to whoever was given a list does not say whether there are others.
      await enter("dueno", "/next/");
      const { id, version } = await client("Coral del Puerto");
      await client("Ajedrez Norte");
      await put([{ ...all("leer"), clients: [id] }]);
      await enter("empleado", "/citas/");
      await page.getByText("Hoy no hay citas.").waitFor();
      await enter("dueno", "/next/");
      assert.equal((await api("/api/admin/client-registry/" + id, "PATCH", { version, state: "archived" })).status, 200);
      await enter("empleado", "/citas/");
      await waits.getByText("No tienes ningún cliente en activo").waitFor();
      // The names come a moment after the sentence, which is already there without them.
      await waits.getByText(/pídeselos a Lucía Roble\.$/).waitFor();
      assert.doesNotMatch(await page.locator("body").innerText(), /Ajedrez/);
    });

    const NEXT = "2027-01-05", title = (page) => page.locator(".cit-week h2"), id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const comeBack = (page) => page.evaluate(() => { dispatchEvent(new Event("focus")); });
    /** A client with these appointments, `[day, time]`, that somebody else noted, and the other person with everything in Citas. */
    async function booked({ company, client, put }, ...times) {
      const { id: one } = await client("Coral del Puerto");
      await put([all("leer"), all("editar"), all("llegada"), all("leer", "clientes")]);
      times.forEach(([date, time], n) => company.visits.make({ id: id(n + 1), client: one, date, time, reason: "Clase " + (n + 1) }, "11111111-1111-4111-8111-111111111111"));
      return one;
    }

    open("an appointment is moved to another day, and whoever moves it knows whether it was saved", async (tools) => {
      const { page, company, enter, origin } = tools, on = (day) => company.visits.list({ from: day, days: 1, reads: { has: () => true }, can: { edit: new Set(), arrive: new Set() }, person: "" }).items.map(({ time }) => time);
      await booked(tools, [TODAY, "09:00"]);
      await enter("empleado", "/citas/");
      const moving = async (time, to, at) => {
        await page.getByRole("button", { name: `Mover: Coral del Puerto, ${time}` }).click();
        assert.equal(await box(page).getByRole("heading").innerText(), "Mover la cita de Coral del Puerto");
        assert.deepEqual([await box(page).getByLabel("Hora").inputValue(), await box(page).locator("select, [name=reason]").count()], [time, 0]);
        await box(page).getByLabel("Día").fill(to);
        await box(page).getByLabel("Hora").fill(at);
        await box(page).getByRole("button", { name: "Guardar cambio" }).click();
      };
      let times = 0, answer = (route) => (times === 1 ? unheard(route) : route.fallback());
      await page.route("**/api/citas/v1/mover", (route) => { times += 1; return answer(route); });
      // The first answer is lost: asked again, it was moved once, and its week is the one on screen.
      await moving("09:00", NEXT, "17:30");
      await page.locator(".cit-day li[aria-current]").waitFor();
      assert.deepEqual([await title(page).innerText(), times, on(TODAY), on(NEXT)], ["4 – 10 de enero de 2027", 2, [], ["17:30"]]);
      assert.match(await said(week(page)), /^17:30 Coral del Puerto Clase 1/);
      assert.equal(await note(page).isVisible(), false);
      // One that never arrives: whoever closes, or leaves the page, reads that it was not saved, and sees where it is.
      answer = (route) => route.abort();
      for (const leave of [() => page.keyboard.press("Escape"), async () => { await page.goto(origin + "/next/"); await page.goto(origin + "/citas/"); }]) {
        await moving("17:30", TODAY, "12:00");
        await box(page).getByText(/no se sabe si el cambio se ha guardado/).waitFor();
        await leave();
        await note(page).getByText("El cambio no se ha guardado. Ya ves cómo está la cita ahora.").waitFor();
        assert.deepEqual([await title(page).innerText(), on(NEXT)], ["4 – 10 de enero de 2027", ["17:30"]]);
      }
      // Somebody else moved it before.
      answer = (route) => route.fallback();
      await page.getByRole("button", { name: /^Mover: / }).click();
      company.visits.move({ id: id(1), revision: 1, date: NEXT, time: "18:00" });
      await box(page).getByLabel("Hora").fill("19:00");
      await box(page).getByRole("button", { name: "Guardar cambio" }).click();
      await note(page).getByText("Otra persona ha cambiado esta cita. Ya ves cómo está ahora.").waitFor();
      assert.match(await said(week(page)), /^18:00/);
    });

    open("whoever cancels one of another week stays in that week, and its name says both months", async (tools) => {
      const { page, enter } = tools;
      await booked(tools, [NEXT, "10:00"], [NEXT, "11:00"]);
      await enter("empleado", "/citas/");
      await page.getByText("Hoy no hay citas.").waitFor();
      assert.equal(await title(page).innerText(), "28 de diciembre de 2026 – 3 de enero de 2027");
      const arrows = () => Promise.all(["Semana anterior", "Semana siguiente"].map(async (name) => { const { x, y } = await page.getByRole("button", { name }).boundingBox(); return [Math.round(x), Math.round(y)]; }));
      const [before, next] = await arrows();
      assert.equal(before[1], next[1], "a long name does not part the arrows");
      await page.getByRole("button", { name: "Semana siguiente" }).click();
      await page.getByRole("button", { name: "Anular: Coral del Puerto, 10:00" }).click();
      await box(page).getByRole("button", { name: "Anular", exact: true }).click();
      await week(page).getByText("10:00").waitFor({ state: "detached" });
      await week(page).getByText("11:00").waitFor();
      assert.deepEqual([await title(page).innerText(), await week(page).count(), await note(page).isVisible()], ["4 – 10 de enero de 2027", 1, false]);
    });

    open("from the page of a client, «Abrir» goes to the week of their next appointment", async (tools) => {
      const { page, enter } = tools, one = await booked(tools, [NEXT, "10:00"]);
      await enter("empleado", "/next/clientes/?cliente=" + one);
      await page.locator('a[href^="/citas/?"]').first().click();
      await page.locator(".cit-day li[aria-current]").waitFor();
      assert.deepEqual([await title(page).innerText(), await week(page).count()], ["4 – 10 de enero de 2027", 1]);
    });

    open("an open agenda is brought up to date when somebody comes back to it and every minute, and moves nothing if nothing has changed", async (tools) => {
      const { page, company, enter } = tools;
      await booked(tools, [TODAY, "16:00"], [TODAY, "18:00"]);
      await page.clock.install();
      await enter("empleado", "/citas/");
      await week(page).first().waitFor();
      await page.evaluate(() => { document.querySelector(".cit-day li").mark = true; });
      await Promise.all([page.waitForResponse((response) => response.url().includes("/api/citas/v1/lista")), comeBack(page)]);
      await page.waitForLoadState("networkidle");
      assert.equal(await page.evaluate(() => document.querySelector(".cit-day li").mark === true), true, "nothing has changed");
      // Somebody moves the first one while this person is on a button of the second.
      const last = page.getByRole("button", { name: "Anular: Coral del Puerto, 18:00" });
      await last.focus();
      company.visits.move({ id: id(1), revision: 0, date: TODAY, time: "16:30" });
      await comeBack(page);
      await week(page).getByText("16:30").waitFor();
      assert.deepEqual([await week(page).getByText("16:00").count(), await last.evaluate((node) => node === document.activeElement)], [0, true]);
      // Without coming back to it, in a minute.
      company.visits.cancel({ id: id(1), revision: 1 });
      await page.clock.fastForward(61_000);
      await week(page).getByText("16:30").waitFor({ state: "detached" });
      // What cannot be read says that it may be old, and what was there stays.
      await page.route("**/api/citas/v1/lista?*", (route) => route.abort());
      await comeBack(page);
      await note(page).getByText("No se han podido poner al día las citas. Puede haber cambiado algo.").waitFor();
      assert.equal(await week(page).count(), 1);
      await page.unroute("**/api/citas/v1/lista?*");
      await comeBack(page);
      await note(page).waitFor({ state: "hidden" });
    });

    open("what somebody is writing is not touched while others work", async (tools) => {
      const { page, company, enter } = tools;
      await booked(tools, [TODAY, "16:00"]);
      await enter("empleado", "/citas/");
      await write(page, "09:30");
      company.visits.cancel({ id: id(1), revision: 0 });
      await comeBack(page);
      await page.waitForLoadState("networkidle");
      assert.deepEqual([await page.getByLabel("Hora").inputValue(), await week(page).count()], ["09:30", 1]);
    });

    // In one session, one after another: the pass that Citas receives is still the one of before the client.
    const mine = [{ ...all("leer"), role: "admin" }, { ...all("editar"), role: "admin" }, { ...all("leer", "clientes"), role: "admin" }];
    open("a client registered a moment ago can be given an appointment at once", async ({ page, client, put, origin }) => {
      await client("Coral del Puerto");
      await put(mine);
      await page.goto(origin + "/citas/");
      await page.getByText("Hoy no hay citas.").waitFor();
      await client("Ajedrez Norte");
      await page.reload();
      await page.getByRole("button", { name: "Nueva cita" }).click();
      await page.getByLabel("Quién viene").selectOption({ label: "Ajedrez Norte" });
      await page.getByLabel("Hora").fill("10:00");
      await page.getByLabel("Para qué").fill("Prueba");
      await save(page);
      await week(page).getByText("Ajedrez Norte").waitFor();
    });

    open("the first click after registering the first client opens the agenda", async ({ page, client, put, origin }) => {
      await put(mine);
      await page.goto(origin + "/citas/");
      await page.getByText("Primero hace falta un cliente").waitFor();
      await page.getByRole("link", { name: "Ir a Clientes" }).click();
      await page.waitForURL("**/next/clientes/");
      await client("Coral del Puerto");
      await page.goto(origin + "/citas/");
      await page.getByRole("button", { name: "Nueva cita" }).click();
      await page.getByLabel("Quién viene").selectOption({ label: "Coral del Puerto" });
    });

    open("an owner without the permission reads where they give it to themselves, and anybody else, whom to ask", async ({ page, enter, origin }) => {
      await page.goto(origin + "/citas/");
      await page.waitForURL("**/_shell/sin-acceso/appointments/");
      const main = page.locator("main"), go = main.getByRole("link", { name: "Abrir Permisos" });
      await go.waitFor();
      assert.match(await said(main), /No tienes permiso para entrar en Citas Dátelo en Administración, en «Permisos», por rol o por persona, y vuelve a entrar desde el menú\. Abrir Permisos Volver a Inicio$/);
      assert.deepEqual([await go.getAttribute("href"), await main.locator(".is-primary:visible").count()], ["/equipo/#permisos", 1]);
      await go.click();
      await page.locator("[data-permisos]").getByLabel("Rol", { exact: true }).waitFor();
      await enter("empleado", "/citas/");
      await main.getByText("Pídeselo a Lucía Roble y vuelve a entrar desde el menú.").waitFor();
      assert.deepEqual([await go.isVisible(), await main.locator("[data-ok-own]").first().isVisible()], [false, false]);
    });

    open("a client whose appointments this person may write and not see is not offered to them", async ({ page, client, put, enter }) => {
      const { id } = await client("Coral del Puerto");
      await client("Ajedrez Norte");
      await put([{ ...all("leer"), clients: [id] }, all("editar"), all("leer", "clientes")]);
      await enter("empleado", "/citas/");
      await page.getByRole("button", { name: "Nueva cita" }).click();
      assert.deepEqual(await page.getByLabel("Quién viene").locator("option").allTextContents(), ["Elige a alguien", "Coral del Puerto"]);
    });

    open("today is the day of the company in Inicio and in Clientes, wherever the phone is", async ({ page, client, put, enter, company }) => {
      const { id } = await client("Coral del Puerto");
      await put([all("leer"), all("leer", "clientes")]);
      company.visits.make({ id: "00000000-0000-4000-8000-000000000001", client: id, date: TODAY, time: "09:15", reason: "Primera clase" }, "11111111-1111-4111-8111-111111111111");
      // In Madrid it is already the 28th; in Los Angeles, still the afternoon of the 27th.
      await page.clock.setFixedTime(new Date("2026-12-27T23:30:00Z"));
      await enter("empleado", "/next/");
      const row = page.locator(".ok-row", { hasText: "Primera clase" });
      await row.waitFor();
      assert.equal(await row.locator(".ok-row-when").innerText(), "hoy");
      assert.equal(await page.locator("#ok-g-today + ul", { has: row }).count(), 1);
      await enter("empleado", "/next/clientes/");
      const beside = page.locator(".ok-client-next", { hasText: "Primera clase" });
      await beside.waitFor();
      assert.equal(await beside.locator("small").innerText(), "hoy");
    }, { timezoneId: "America/Los_Angeles" });
  });
}
