// Citas in a company just installed, with the real portal: what somebody reads when the answer to «Guardar cita» is lost, what
// they read before the company has any client, and which day is today for a phone that is far away.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithAppointments, firstDay } from "../test-support/company-with-appointments.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithAppointments({ after }), TODAY = "2026-12-28", LIST = "**/api/citas/v1/lista";
// Seven in the morning, whatever the clock says: with the hour of whoever runs it, which one comes next, that is drawn larger, was another one between nine and ten.
const NOW = () => new Date(TODAY + "T07:00:00").getTime();
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
const all = (action, app = "appointments") => ({ kind: "rol", role: "member", app, action, clients: "*" });

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use, more = {}) => test(title, { timeout: 120_000 }, async (t) => {
      const company = await start({ day: () => TODAY, now: NOW });
      t.after(company.close);
      await openOn(t, { browser, context: { ...context, ...more }, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
        const { page, origin, api } = tools, enter = async (who, path) => { await page.goto(`${origin}/__entrar?quien=${who}`); await page.goto(origin + path); };
        await use({ ...tools, company, enter, ...await firstDay(api) });
      });
    });

    const week = (page) => page.locator(".cit-day li[data-id]"), box = (page) => page.getByRole("dialog"), note = (page) => page.locator(".cit .ok-alert");
    const on = (time) => `el lunes 28 de diciembre a las ${time}`;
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
      await note(page).getByText(`La cita está guardada: es ${on("09:00")}.`).waitFor();
      assert.match(await said(week(page)), / 09:00 Coral del Puerto Primera clase/);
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
      await note(page).getByText(`La cita está guardada: es ${on("09:00")}.`).waitFor();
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
      await note(page).getByText(`La cita está guardada: es ${on("09:00")}.`).waitFor();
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
      await put([all("leer"), { ...all("leer"), role: "admin" }, all("leer", "clientes"), { ...all("leer", "clientes"), role: "admin" }]);
      await page.goto(origin + "/citas/");
      await waits.waitFor();
      assert.match(await said(waits), /^Primero hace falta un cliente .* no hay ninguno en activo\. Créalo en Clientes y vuelve a Citas\. Ir a Clientes$/);
      assert.equal(await waits.getByRole("link").getAttribute("href"), "/next/clientes/");
      await enter("empleado", "/citas/");
      await waits.getByText("Pide a Lucía Roble que lo cree").waitFor();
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
        await note(page).getByText("El cambio no se ha guardado: la cita es el martes 5 de enero a las 17:30.").waitFor();
        assert.deepEqual([await title(page).innerText(), on(NEXT)], ["4 – 10 de enero de 2027", ["17:30"]]);
      }
      // Somebody else moved it before.
      answer = (route) => route.fallback();
      await page.getByRole("button", { name: /^Mover: / }).click();
      company.visits.move({ id: id(1), revision: 1, date: NEXT, time: "18:00" });
      await box(page).getByLabel("Hora").fill("19:00");
      await box(page).getByRole("button", { name: "Guardar cambio" }).click();
      await note(page).getByText("Otra persona ha cambiado esta cita: es el martes 5 de enero a las 18:00.").waitFor();
      assert.match(await said(week(page)), / 18:00 Coral del Puerto/);
    });

    // A day that does not fit on the screen, and what is done is done to its last appointment, at 23:43: nobody should have to
    // look for what came of it, and what was said does not stay when it is no longer so.
    const OTHER = "11111111-1111-4111-8111-111111111111", since = (time) => `La cita de Coral del Puerto ha cambiado: ahora es ${on(time)}.`, AWAY = "La cita de Coral del Puerto ya no está en la semana que ves.";
    /** Whether it can be read without scrolling, or where it is. The week can be drawn again between finding it and looking: then it is found again. */
    async function inSight(place) {
      const seen = await place.evaluate((node) => {
        const { top, bottom, left, right } = node.getBoundingClientRect();
        if (!node.isConnected) return null;
        return [top + 2, bottom - 2].every((y) => node.contains(document.elementFromPoint((left + right) / 2, y))) || `from ${top} to ${bottom} of ${innerHeight}, with the page at ${scrollY} of ${document.documentElement.scrollHeight}`;
      });
      return seen ?? inSight(place);
    }
    async function reads(place, text) {
      await place.getByText(text, { exact: true }).waitFor();
      assert.deepEqual([await place.count(), await inSight(place)], [1, true], "in sight: " + text);
    }
    const crowded = (tools) => booked(tools, ...Array.from({ length: 15 }, (_, n) => [TODAY, String(n + 8).padStart(2, "0") + ":00"]));
    const press = (page, what) => page.getByRole("button", { name: `${what}: Coral del Puerto, 23:43` }).click();
    async function change(page) {
      await press(page, "Mover");
      await box(page).getByLabel("Hora").fill("23:50");
      await box(page).getByRole("button", { name: "Guardar cambio" }).click();
    }
    async function noteLast(page) { await write(page, "23:43"); await save(page); }
    /** What is cancelled waits six seconds, or until this person leaves the page: that is what sends it here. */
    const goes = (page) => page.evaluate(() => { dispatchEvent(new Event("pagehide")); });
    async function cancelLast(page) { await press(page, "Anular"); await page.getByRole("button", { name: "Deshacer: Coral del Puerto, 23:43" }).waitFor(); await goes(page); }
    const arrive = (page) => week(page).filter({ hasText: "23:43" }).getByRole("button", { name: "Ha llegado: Coral del Puerto" }).click();
    /** Whoever closes, or comes back to the page, without knowing what came of it. */
    const unsure = (page) => reads(box(page).getByRole("alert"), /^No ha llegado la respuesta y no se sabe si (la cita|el cambio) se ha guardado\. Reintenta/);
    const closing = (act) => async (page) => { await act(page); await unsure(page); await page.keyboard.press("Escape"); };
    const comingBack = (act) => async (page) => { await act(page); await unsure(page); await page.reload(); };
    const cut = (route) => route.abort(), refused = (status) => (route) => route.fulfill({ status, json: {} });
    /**
     * `act`: what this person does, and `answer`, what becomes of what they send. `first`: what somebody else does just before it
     * arrives. `says`: what they read. `then`: what somebody else does after; `next`: what they read when the week is read again,
     * or nothing. `fresh`: the appointment is not there before. `path`: where the page is opened. `foot`: it is read at the foot.
     */
    const tell = (title, cases) => open(title, async (tools) => {
      const { page, company, enter, origin } = tools, client = await crowded(tools);
      let answer = null, sent = null;
      const now = () => company.visits.find(sent.id), which = () => ({ id: sent.id, revision: now().revision }), others = {
        move: (time) => company.visits.move({ ...which(), date: TODAY, time }), cancel: () => company.visits.cancel(which()), arrive: (done = true) => company.visits.arrive({ ...which(), done }, OTHER),
        note: () => company.visits.make({ client, date: TODAY, time: "23:43", reason: "Clase", ...sent }, OTHER), another: (time = "23:55") => company.visits.make({ id: crypto.randomUUID(), client, date: TODAY, time, reason: "Clase" }, OTHER), above: () => ["08:01", "08:02", "08:03", "08:04"].forEach((time) => others.another(time)) };
      await page.route("**/api/citas/v1/*", (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        sent = route.request().postDataJSON();
        return answer ? answer(route) : route.fallback();
      });
      await enter("empleado", "/citas/");
      for (const [n, { act, first, says, then, next, fresh = false, path = "/citas/", foot = false, ...one }] of cases.entries()) {
        sent = { id: id(100 + n) };
        if (!fresh) others.note();
        await page.goto(origin + path);
        await week(page).nth(14).waitFor();
        answer = first ? (route) => { first(others); return route.fallback(); } : (route) => one.answer(route, others);
        await act(page);
        await reads(note(page), says);
        const beside = now() && !foot ? 1 : 0;
        assert.deepEqual([await page.locator(`li[data-id="${sent.id}"] .ok-alert`).count(), await page.locator("li .ok-alert").count()], [beside, beside], "beside its appointment, and no other: " + says);
        answer = null;
        then(others);
        await comeBack(page);
        await page.waitForFunction((many) => document.querySelectorAll(".cit-day li[data-id]").length === many, kept(company).length);
        if (next) await reads(note(page), next);
        else await note(page).waitFor({ state: "detached" });
        if (now()?.arrived_by) others.arrive(false);
        if (now()) others.cancel();
      }
    });

    tell("what came of a change is read where the person is, and does not stay when it is no longer so", [
      { act: closing(change), answer: cut, says: `El cambio no se ha guardado: la cita es ${on("23:43")}.`, then: ({ above }) => above(), next: `El cambio no se ha guardado: la cita es ${on("23:43")}.` },
      { act: closing(change), answer: unheard, says: `El cambio se ha guardado: la cita es ${on("23:50")}.`, then: ({ move }) => move("08:05"), next: since("08:05") },
      { act: comingBack(change), foot: true, answer: cut, says: `El cambio no se ha guardado: la cita es ${on("23:43")}.`, then: ({ cancel }) => cancel(), next: AWAY },
      { act: change, first: ({ move }) => move("23:30"), says: `Otra persona ha cambiado esta cita: es ${on("23:30")}.`, then: ({ arrive }) => arrive() },
      { act: change, first: ({ cancel }) => cancel(), says: "Esa cita ya no está.", then: ({ another }) => another(), next: "Esa cita ya no está." },
    ]);

    tell("what came of a new appointment is read where the person is, and does not stay when it is no longer so", [
      { act: closing(noteLast), answer: unheard, says: `La cita está guardada: es ${on("23:43")}.`, then: ({ cancel }) => cancel(), next: AWAY },
      { act: comingBack(noteLast), foot: true, answer: unheard, says: `La cita está guardada: es ${on("23:43")}.`, then: ({ move }) => move("08:05"), next: since("08:05") },
      { act: noteLast, answer: async (route, { cancel }) => { if ((await route.fetch()).status() === 201) cancel(); return route.fallback(); }, says: "La cita se guardó y después alguien la anuló. Ya no está.", then: ({ another }) => another(), next: "La cita se guardó y después alguien la anuló. Ya no está." },
      { act: closing(noteLast), answer: cut, says: "Esa cita no está apuntada.", then: ({ note: late }) => late(), next: `La cita está guardada: es ${on("23:43")}.` },
    ].map((one) => ({ ...one, fresh: true })));

    tell("what came of cancelling and of an arrival is read where the person is, and does not stay when it is no longer so", [
      { act: cancelLast, answer: unheard, says: "La cita está anulada.", then: ({ another }) => another(), next: "La cita está anulada." },
      { act: cancelLast, answer: cut, says: `La cita no se ha anulado: es ${on("23:43")}.`, then: ({ cancel }) => cancel(), next: AWAY },
      { act: arrive, answer: cut, says: "No se ha podido guardar. Prueba otra vez.", then: (others) => others.arrive() },
      { act: arrive, first: (others) => others.arrive(), says: `Otra persona ha cambiado esta cita: es ${on("23:43")}, con la llegada apuntada.`, then: (others) => others.arrive(false) },
      { act: arrive, answer: refused(404), says: `La llegada se apunta el mismo día, y la cita es ${on("23:43")}.`, then: ({ move }) => move("08:05"), next: since("08:05") },
      { act: arrive, answer: refused(403), says: "Ya no tienes permiso para eso. Lo da quien administra, en Administración.", then: ({ cancel }) => cancel(), next: AWAY },
    ]);

    const REFUSED = "No se ha guardado. Revisa el día, la hora y para qué es.", held = (act) => async (page) => {
      await act(page);
      await box(page).getByRole("button", { name: "Guardando…" }).waitFor();
      await box(page).getByRole("button", { name: "Cerrar" }).click();
      await reads(note(page), "Guardando la cita…");
    };
    // The server takes long enough for whoever closes to read that it is on its way.
    const slowly = async (route) => { await new Promise((done) => setTimeout(done, 1500)); return refused(422)(route); };
    tell("what is refused after closing is said beside that appointment, and never beside another", [
      { act: held(change), answer: slowly, says: REFUSED, then: ({ cancel }) => cancel(), next: AWAY },
      { act: held(noteLast), answer: slowly, says: REFUSED, fresh: true, path: "/citas/?item=" + id(1), then: ({ another }) => another(), next: REFUSED },
    ]);

    open("what is said is in sight also when the frame comes after the week", async (tools) => {
      const { page, company, enter } = tools;
      await crowded(tools);
      company.visits.make({ id: id(99), client: company.visits.find(id(1)).client, date: TODAY, time: "23:43", reason: "Clase" }, OTHER);
      await enter("empleado", "/citas/");
      await page.route("**/api/citas/v1/mover", cut);
      let release;
      await page.route("**/_frame/v1/module.html*", async (route) => { await new Promise((done) => { release = done; }); await route.fallback(); });
      const framed = page.locator(".ok-frame .cit"), says = `El cambio no se ha guardado: la cita es ${on("23:43")}.`;
      await change(page);
      await unsure(page);
      await page.reload({ waitUntil: "commit" });
      await reads(note(page), says);
      assert.equal(await framed.count(), 0);
      release();
      await framed.waitFor();
      await reads(note(page), says);
      // Opened from the page of its client, the same.
      await page.goto("about:blank");
      await page.goto(`${tools.origin}/citas/?item=${id(99)}`, { waitUntil: "commit" });
      const open = page.locator("li[aria-current]");
      await open.waitFor();
      release();
      await framed.waitFor();
      assert.equal(await inSight(open), true);
    });

    open("what comes by itself is read at the foot, and nothing moves under whoever is reading", async (tools) => {
      const { page, company, enter } = tools, row = page.locator(`li[data-id="${id(8)}"]`), LIST_READ = "**/api/citas/v1/lista?*";
      await crowded(tools);
      // Where the first ones of the day are above what is seen: the first one in sight is what stays in its place.
      if (wide) await page.setViewportSize({ width: 1440, height: 640 });
      await enter("empleado", "/citas/");
      await row.waitFor();
      await row.evaluate((node) => { node.scrollIntoView({ block: "center" }); });
      assert.ok((await page.locator(`li[data-id="${id(1)}"]`).boundingBox()).y < 0, "the first one is out of sight");
      const { y } = await row.boundingBox(), same = async () => { const now = (await row.boundingBox()).y; assert.ok(Math.abs(now - y) <= 1, `it was at ${y} and is at ${now}`); };
      await page.route(LIST_READ, cut);
      await comeBack(page);
      await reads(note(page), "No se han podido poner al día las citas. Puede haber cambiado algo.");
      await same();
      await page.unroute(LIST_READ);
      await comeBack(page);
      await note(page).waitFor({ state: "detached" });
      await same();
      // Others note three above, and cancel one: what this person was looking at does not move.
      const { client: one } = company.visits.find(id(1));
      for (const n of [1, 2, 3]) company.visits.make({ id: id(50 + n), client: one, date: TODAY, time: "08:1" + n, reason: "Clase" }, OTHER);
      company.visits.cancel({ id: id(2), revision: 0 });
      await comeBack(page);
      await week(page).getByText("08:11").waitFor();
      await same();
      // Nobody knows what came of it, nor can the week be read.
      company.visits.make({ id: id(99), client: one, date: TODAY, time: "23:43", reason: "Clase" }, OTHER);
      await comeBack(page);
      await page.route("**/api/citas/v1/*", cut);
      for (const [act, says] of [[cancelLast, "No se sabe si se ha guardado y no se han podido leer las citas."], [arrive, "No se sabe si se ha guardado y no se han podido leer las citas."]]) {
        await act(page);
        await reads(page.locator(".cit .ok-state p"), says);
        await page.unroute("**/api/citas/v1/*");
        await comeBack(page);
        await reads(note(page), act === arrive ? "No se ha podido guardar. Prueba otra vez." : `La cita no se ha anulado: es ${on("23:43")}.`);
        await page.route("**/api/citas/v1/*", cut);
      }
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
      await title(page).getByText("4 – 10 de enero de 2027").waitFor();
      await page.getByRole("button", { name: "Anular: Coral del Puerto, 10:00" }).click();
      await goes(page);
      await week(page).getByText("10:00").waitFor({ state: "detached" });
      await week(page).getByText("11:00").waitFor();
      assert.deepEqual([await title(page).innerText(), await week(page).count(), await note(page).isVisible()], ["4 – 10 de enero de 2027", 1, false]);
    });

    open("one is cancelled after six seconds, once, and until then it is there and can be taken back", async (tools) => {
      const { page, company, enter } = tools, sends = [], held = page.locator(".cit-do[data-going]"), press = (what, time) => page.getByRole("button", { name: `${what}: Coral del Puerto, ${time}` });
      await booked(tools, [TODAY, "10:00"], [TODAY, "11:00"], [TODAY, "12:00"]);
      page.on("request", (request) => { if (request.url().endsWith("/anular")) sends.push(request.postDataJSON().id); });
      await page.clock.install();
      await enter("empleado", "/citas/");
      // Two quick presses: the second one is not for the «Deshacer» that has come under it.
      await press("Anular", "10:00").dblclick();
      await held.getByText("Se anula la cita del lunes 28.").waitFor();
      assert.deepEqual([await week(page).count(), sends, kept(company)], [3, [], ["10:00", "11:00", "12:00"]]);
      assert.equal(await page.evaluate(() => document.activeElement.hasAttribute("data-cancel")), true, "the focus is on «Deshacer»");
      await page.clock.runFor(1_000);
      await page.keyboard.press("Enter");
      await held.waitFor({ state: "detached" });
      await page.clock.runFor(7_000);
      assert.deepEqual([sends, await press("Anular", "10:00").evaluate((node) => node === document.activeElement)], [[], true]);
      // Another one sends the one before at once, and the last goes by itself.
      await press("Anular", "10:00").click();
      await press("Anular", "11:00").click();
      await week(page).getByText("10:00").waitFor({ state: "detached" });
      assert.deepEqual([sends, kept(company), await held.count()], [[id(1)], ["11:00", "12:00"], 1]);
      // Whoever goes to another week in those six seconds stays to read it, when it could not be done. Somebody moves it in the middle: what this person saw is not what there is, and it is not cancelled.
      company.visits.move({ id: id(2), revision: 0, date: TODAY, time: "11:30" });
      await page.getByRole("button", { name: "Semana siguiente" }).click();
      await note(page).getByText(`Otra persona ha cambiado esta cita: es ${on("11:30")}.`).waitFor();
      assert.deepEqual([sends, kept(company)], [[id(1), id(2)], ["11:30", "12:00"]]);
      assert.equal(await title(page).innerText(), "28 de diciembre de 2026 – 3 de enero de 2027");
      // Asked for again, now of what there is, it goes by itself.
      await press("Anular", "11:30").click();
      await page.clock.runFor(6_100);
      await week(page).getByText("11:30", { exact: true }).waitFor({ state: "detached" });
      assert.deepEqual([sends.length, kept(company)], [3, ["12:00"]]);
      // Two quick presses on «Ha llegado» are one arrival.
      const arrived = week(page).filter({ hasText: "12:00" });
      await page.clock.runFor(1_000);
      await arrived.getByRole("button", { name: "Ha llegado: Coral del Puerto" }).dblclick();
      await arrived.getByRole("button", { name: "Deshacer: Coral del Puerto" }).waitFor();
      assert.ok(company.visits.find(id(3)).arrived_by);
    });

    open("a day is a ruler with now among its hours, and says who comes next and who noted each one", async (tools) => {
      const { page, company, client, put, enter } = tools, lead = page.locator(".cit-lead"), row = (time) => week(page).filter({ hasText: time });
      const { id: one } = await client("Coral del Puerto");
      await put([all("leer"), all("editar"), all("llegada"), all("leer", "clientes")]);
      await enter("empleado", "/citas/");
      await write(page, "00:00");
      await save(page);
      await row("00:00").getByText(/^La apuntó /).waitFor();
      company.visits.make({ id: id(9), client: one, date: TODAY, time: "23:59", reason: "Cierre" }, OTHER);
      company.visits.make({ id: id(10), client: one, date: "2026-12-30", time: "08:30", reason: "Clase" }, OTHER);
      // What follows does not end on Sunday, and after the next week it is another week.
      company.visits.make({ id: id(11), client: one, date: NEXT, time: "09:30", reason: "Clase" }, OTHER);
      company.visits.make({ id: id(12), client: one, date: "2027-01-11", time: "09:45", reason: "Clase" }, OTHER);
      await comeBack(page);
      await lead.getByRole("heading", { name: "Coral del Puerto, hoy a las 23:59" }).waitFor();
      // Two of the same client are told apart by whoever only hears the buttons.
      await page.getByRole("button", { name: "Anular: Coral del Puerto, 08:30, miércoles 30 de diciembre, Clase", exact: true }).waitFor();
      // Nobody knows who that identifier is: it is not said.
      assert.deepEqual([await row("23:59").getByText(/La apuntó/).count(), await lead.locator("li").count(), await page.locator(".cit-rest li time").allInnerTexts()], [0, 2, ["08:30", "09:30"]]);
      const top = async (place) => (await place.boundingBox()).y, now = lead.locator(".cit-now");
      assert.match(await now.innerText(), /^\d\d:\d\d$/);
      assert.ok(await top(row("00:00")) < await top(now) && await top(now) < await top(row("23:59")), "now is between the two");
      assert.deepEqual([await row("00:00").getAttribute("data-past"), await row("23:59").getAttribute("data-next")], ["", ""]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "nothing is cut at the side");
    });

    open("from the page of a client, «Abrir» goes to the week of their next appointment", async (tools) => {
      const { page, enter } = tools, one = await booked(tools, [NEXT, "10:00"]);
      await enter("empleado", "/next/clientes/?cliente=" + one);
      await page.locator('a[href^="/citas/?"]').first().click();
      await page.locator(".cit-day li[aria-current]").waitFor();
      assert.deepEqual([await title(page).innerText(), await week(page).count()], ["4 – 10 de enero de 2027", 1]);
    });

    open("whoever comes to look for one that was moved or cancelled reads who did it and when, in the agenda and in the page of the client", async (tools) => {
      const { page, company, enter, put } = tools, one = await booked(tools, [TODAY, "09:00"], [TODAY, "10:00"], [TODAY, "11:00"], [TODAY, "12:00"]), press = (what, time) => page.getByRole("button", { name: `${what}: Coral del Puerto, ${time}` });
      const off = page.locator(".cit-off");
      await put([all("leer"), all("editar"), all("leer", "clientes")].map((one) => ({ ...one, role: "admin" })));
      await enter("empleado", "/citas/");
      for (const [time, at] of [["09:00", "17:00"], ["10:00", "18:00"]]) {
        await press("Mover", time).click();
        await box(page).getByLabel("Día").fill(NEXT);
        await box(page).getByLabel("Hora").fill(at);
        await box(page).getByRole("button", { name: "Guardar cambio" }).click();
        // Once it is saved the page goes to its week, and the next one is of this week.
        await week(page).filter({ hasText: at }).waitFor();
        if (time === "09:00") await page.getByRole("button", { name: "Semana anterior" }).click();
      }
      // Of what was changed by somebody that the portal does not name, nothing is said.
      company.visits.cancel({ id: id(4), revision: 0 }, OTHER);
      await enter("dueno", "/citas/");
      await press("Anular", "11:00").click();
      await off.filter({ hasText: "11:00" }).waitFor();
      assert.deepEqual([await week(page).filter({ hasText: "11:00" }).count(), await off.count()], [0, 2]);
      assert.match(await said(off.filter({ hasText: "11:00" })), /^11:00 Coral del Puerto, Clase 3 La anuló Lucía Roble, hoy a las \d\d:\d\d LR$/);
      assert.equal(await said(off.filter({ hasText: "12:00" })), "12:00 Coral del Puerto, Clase 4 Anulada");
      // Each one at its hour, among the others of its day.
      assert.deepEqual(await page.locator(".cit-lead li time").allInnerTexts(), ["11:00", "12:00"]);
      await page.getByRole("button", { name: "Semana siguiente" }).click();
      const moved = week(page).filter({ hasText: "17:00" }).locator(".cit-by", { hasText: "La movió" });
      await moved.waitFor();
      // The face is of whoever moved it, who is said first.
      assert.match(await said(moved), /^La movió Mateo Lino, .+ a las \d\d:\d\d(?: La apuntó .+)? ML$/);
      // One still to come that is cancelled: the page of the client says it once, beside the one that was moved.
      await press("Anular", "18:00").click();
      await off.filter({ hasText: "18:00" }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "nothing is cut at the side");
      await page.clock.setFixedTime(new Date(TODAY + "T10:00:00"));
      await enter("dueno", "/next/clientes/?cliente=" + one);
      const next = page.locator(".ok-cl-next li"), ended = next.filter({ hasText: "La anuló" });
      await ended.waitFor();
      assert.match(await said(ended), /, a las 18:00 La anuló Lucía Roble, .+ a las \d\d:\d\d$/);
      assert.match(await said(next.first()), /La movió Mateo Lino, .+ a las \d\d:\d\d$/);
      assert.equal(await ended.count(), 1);
      // It opens the agenda where it was, that says there what came of it.
      await ended.getByRole("link").click();
      await page.locator(".cit-off[aria-current]", { hasText: "18:00" }).waitFor();
      assert.equal(await note(page).count(), 0);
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

    open("a pass that runs out on its way to the week is not noticed", async (tools) => {
      const { page, enter } = tools;
      let times = 0;
      await booked(tools, [TODAY, "16:00"]);
      await page.route("**/api/citas/v1/lista?*", (route) => (++times === 1 ? route.fulfill({ status: 401, json: { error: { code: "expired" } } }) : route.fallback()));
      await enter("empleado", "/citas/");
      await week(page).getByText("16:00").waitFor();
      // Read again by itself, and maybe once more when the page ends loading.
      assert.deepEqual([times > 1, await note(page).isVisible()], [true, false]);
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
      const main = page.locator("main"), go = main.getByRole("link", { name: "Abrir Administración" });
      await go.waitFor();
      assert.match(await said(main), /No tienes permiso para entrar en Citas Dátelo en Administración, en tu nombre o en tu puesto, y vuelve a entrar desde el menú\. Abrir Administración Volver a Inicio$/);
      assert.deepEqual([await go.getAttribute("href"), await main.locator(".is-primary:visible").count()], ["/equipo/", 1]);
      await go.click();
      await page.locator(".adm-row", { hasText: "Lucía Roble" }).waitFor();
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

    open("today is the day of the company in Inicio and in Clientes, wherever the phone is", async ({ page, client, put, enter, company, api }) => {
      const { id } = await client("Coral del Puerto"), me = async () => (await api("/auth/session")).body.user.id, owner = await me();
      await put([all("leer"), all("leer", "clientes")]);
      // In Madrid it is already the 28th; in Los Angeles, still the afternoon of the 27th.
      await page.clock.setFixedTime(new Date("2026-12-27T23:30:00Z"));
      // The one that somebody else noted is in «Hoy», with whose it is, and it does not lead by itself.
      company.visits.make({ id: "00000000-0000-4000-8000-000000000002", client: id, date: TODAY, time: "09:10", reason: "Ensayo" }, owner);
      await enter("empleado", "/next/");
      const other = page.locator(".ok-ruler li", { hasText: "Ensayo" }), front = page.locator("#ok-lead-title");
      await other.getByText("La apuntó Lucía", { exact: true }).waitFor();
      assert.equal(await front.innerText(), "No tienes nada pendiente");
      await other.locator("a").click();
      await page.locator(".ok-lead-talk", { hasText: "La apuntó Lucía Roble" }).waitFor();
      assert.match(await front.innerText(), /^Ensayo, hoy, a las 0?9:10$/);
      company.visits.make({ id: "00000000-0000-4000-8000-000000000001", client: id, date: TODAY, time: "09:15", reason: "Primera clase" }, await me());
      await enter("empleado", "/next/");
      // Its hour has not come: with nothing else waiting it leads by itself, although the other one is before, and it is not in the list.
      const lead = page.locator(".ok-lead", { hasText: "Primera clase" });
      await lead.waitFor();
      assert.match(await lead.innerText(), /hoy, a las 0?9:15/);
      assert.equal(await page.getByText("La apuntó").count(), 1, "and nothing says of theirs that they noted it");
      assert.equal(await page.locator(".ok-row", { hasText: "Primera clase" }).count(), 0);
      // Its hour is past in Madrid, and not where the phone is: it does not lead, it is not counted, and it is not what comes next with its client.
      await page.clock.setFixedTime(new Date("2026-12-28T08:16:00Z"));
      await enter("empleado", "/next/");
      const over = page.locator(".ok-turns-later + .ok-rows > .ok-row", { hasText: "Primera clase" });
      await over.waitFor();
      assert.match(await over.innerText(), /Era hoy, a las 0?9:15(?! · La)/);
      assert.match(await page.locator(".ok-turns-later + .ok-rows > .ok-row", { hasText: "Ensayo" }).innerText(), /Era hoy, a las 0?9:10 · La apuntó Lucía/);
      assert.deepEqual([await page.locator("#ok-turns").innerText(), await lead.count(), await page.getByText("Cita hoy").count()], ["No te espera nada", 0, 0]);
      await page.clock.setFixedTime(new Date("2026-12-27T23:30:00Z"));
      await enter("empleado", "/next/clientes/");
      const beside = page.locator(`[data-client-row="${id}"] .is-work`);
      await beside.waitFor();
      assert.match(await said(beside), /^Cita hoy, a las 0?9:10 · Ensayo · La apuntó Lucía$/);
      if (wide) {
        const visits = page.locator(".ok-directory-work a");
        assert.match(await said(visits.first().locator("time")), /hoy\s*0?9:10/i);
        assert.equal(await said(visits.first().locator("b")), "Ensayo");
        assert.equal(await said(visits.first().locator("small")), "Dentro de 8 h 40 min · La apuntó Lucía");
        assert.doesNotMatch(await said(visits.nth(1)), /La apuntó/);
      }
    }, { timezoneId: "America/Los_Angeles" });
  });
}
