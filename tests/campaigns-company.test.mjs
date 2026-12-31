// Campañas in a company just installed, with the real portal: the story of a poster from its first version to the good one, what
// somebody reads when a picture or an answer is lost, and what they read when it changes while they look at it.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { companyWithCampaigns } from "../test-support/company-with-campaigns.mjs";
import { firstDay } from "../test-support/company-with-appointments.mjs";
import { browsers, homeReady, keyboard, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithCampaigns({ after }), TODAY = "2026-12-29", BAKERY = "Panadería Calamiga", OTHER = "Mateo Lino";
const all = (action, app = "campaigns") => ({ kind: "rol", role: "member", app, action, clients: "*" });
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
/** A picture of one colour, `[red, green, blue, opacity]`, as a program would write it. */
function png(width, height, colour) {
  const part = (kind, body) => { const bytes = Buffer.concat([Buffer.from(kind), body]), out = Buffer.alloc(bytes.length + 8); out.writeUInt32BE(body.length); bytes.copy(out, 4); out.writeUInt32BE(crc32(bytes), bytes.length + 4); return out; };
  const size = Buffer.alloc(13); size.writeUInt32BE(width); size.writeUInt32BE(height, 4); size.set([8, 6], 8);
  const line = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: width }, () => Buffer.from(colour)))]);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", size), part("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => line)))), part("IEND", Buffer.alloc(0))]);
}
const image = (name, colour = [200, 30, 30, 255], width = 300, height = 420) => ({ name, mimeType: "image/png", buffer: png(width, height, colour) });

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    /** Nora is the owner, and Marta the other person: she sees the bakery and decides on its pieces. */
    const open = (title, use) => test(title, { timeout: 240_000 }, async (t) => {
      const company = await start({ day: () => TODAY });
      t.after(company.close);
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
        const { page, origin, api } = tools, enter = async (who, path) => { await page.goto(`${origin}/__entrar?quien=${who === "nora" ? "dueno" : "empleado"}`); await page.goto(origin + path); }, first = await firstDay(api);
        await use({ ...tools, company, enter, ...first, ready: async () => {
          const { id: client } = await first.client(BAKERY);
          await first.put([...["leer", "editar"].map((action) => ({ ...all(action), role: "admin" })), { ...all("leer", "clientes"), role: "admin" }, all("leer"), all("aprobar"), all("leer", "clientes")]);
          return client;
        } });
      });
    });
    /** What is decided waits six seconds, or until whoever decides leaves the page. */
    const sent = (page) => page.evaluate(() => dispatchEvent(new Event("pagehide")));
    const box = (page) => page.locator(".cam-dialog"), piece = (page) => page.locator(".cam-layer"), press = (page, what) => page.getByRole("button", { name: what, exact: true }), shot = (page) => page.locator(".cam-shot > img"),
      approves = (page) => page.getByRole("button", { name: /^Aprobar la versión/ }), sends = (page) => piece(page).getByRole("button", { name: /^Enviar/ });
    /** The whole form, up to «Subir». */
    async function fill(page, { file = image("cartel-reyes-v1.png"), name = "Cartel de Reyes", due = "2027-01-03", original } = {}) {
      await box(page).getByLabel("Imagen", { exact: true }).setInputFiles(file);
      await box(page).getByRole("img", { name: "Así se verá" }).waitFor();
      if (name) { await box(page).getByLabel("Nombre de la pieza").fill(name); await box(page).getByLabel("Para cuándo").fill(due); }
      if (original) await box(page).getByLabel("Nombre del archivo original").fill(original);
    }
    const upload = async (page, more) => { await press(page, "Subir una pieza").click(); await fill(page, more); await press(page, "Subir").click(); };
    /** A version that is already there, uploaded by the first person of the company. */
    async function made(tools, { id = crypto.randomUUID(), name = "Cartel de Reyes" } = {}) {
      const client = await tools.ready();
      await tools.page.goto(tools.origin + "/campanas/");
      await upload(tools.page, { name });
      await tools.page.getByText("Versión 1 subida.").waitFor();
      return { client, id: new URL(tools.page.url()).searchParams.get("item") };
    }
    /** Another version, as if Nora sent it from her computer while Marta looks at the one before. */
    function another(company, id) {
      const db = company.pieces, { client, n, made_by: who } = db.find(id), picture = crypto.randomUUID(), last = db.detail(id, who, { edit: new Set(), approve: new Set() }).versions[0];
      db.keep({ id: picture, client, small: { bytes: db.small(last.picture) }, picture: { bytes: db.picture(last.picture), width: last.width, height: last.height } }, who);
      db.add({ id, after: n, picture, file: `cartel-reyes-v${n + 1}.psd` }, who);
    }
    /** More pieces of the same person and client, with the picture of that one. */
    function adding(company, { client, id }) {
      const db = company.pieces, { made_by: uploader } = db.find(id), first = db.detail(id, uploader, { edit: new Set(), approve: new Set() }).versions[0], copy = { small: { bytes: db.small(first.picture) }, picture: { bytes: db.picture(first.picture), width: first.width, height: first.height } };
      return (name, due = "2027-01-08") => { const one = { id: crypto.randomUUID(), picture: crypto.randomUUID() }; db.keep({ id: one.picture, client, ...copy }, uploader); db.make({ ...one, name, client, due, file: name + ".psd" }, uploader); return one.id; };
    }
    /** She presses, and presses the yes: the second of two quick presses is not one. */
    async function withdraw(page) { for (let press_ = 0; press_ < 2; press_++) { await page.waitForTimeout(700); await press(page, "Retirar la pieza").click(); } }
    const stateOf = (company, id) => { const { n, what, text } = company.pieces.find(id); return [n, what, text]; };

    open("the link from the mail opens the poster. A thumbnail leaves it waiting, the open version does not", async tools => {
      const { id } = await made(tools);
      const { page, enter, company, api } = tools;
      await enter("marta", "/campanas/");
      await page.getByRole("link", { name: /Cartel de Reyes/ }).waitFor();
      const { body: { user } } = await api("/auth/session");
      const opened = () => company.pieces.waiting().find(row => row.id === id).opened;
      assert.deepEqual(opened(), []);
      await page.goto(tools.origin + "/campanas/?item=" + id);
      await shot(page).waitFor();
      await press(page, "Aprobar la versión 1").waitFor();
      assert.deepEqual(opened(), [user.id]);
      another(company, id);
      assert.deepEqual(opened(), []);
    });

    open("with nobody else to approve it says so, and whoever administers has the way to give that permission", async (tools) => {
      const { page, enter, put, client } = tools, own = (action, app) => ({ ...all(action, app), role: "admin" }), way = page.getByRole("link", { name: "Dar ese permiso en Administración" });
      await client(BAKERY);
      await put([own("leer"), own("editar"), own("aprobar"), own("leer", "clientes"), all("leer"), all("editar"), all("leer", "clientes")]);
      await page.goto(tools.origin + "/campanas/");
      await page.getByText("Sube la primera. La tiene que aprobar otra persona, y todavía no hay nadie más con ese permiso.").waitFor();
      assert.equal(new URL(await way.getAttribute("href"), page.url()).pathname, "/equipo/");
      await upload(page);
      await page.getByText("Versión 1 subida.", { exact: true }).waitFor();
      await page.getByText("La has subido tú, y la tiene que aprobar otra persona. Todavía no hay nadie más con ese permiso.").waitFor();
      assert.equal(await way.count(), 1);
      // Marta does not administer. The one of Nora can be approved by nobody else than Nora, and Marta's by Nora.
      await enter("marta", "/campanas/");
      await upload(page, { name: "Tarjeta" });
      await page.getByText("La has subido tú: la aprueba otra persona.").waitFor();
      assert.equal(await way.count(), 0);
      await enter("nora", "/campanas/");
      await put([all("aprobar")]);
      await page.goto(tools.origin + "/campanas/");
      await page.getByRole("link", { name: /Cartel de Reyes/ }).click();
      await page.getByText("La has subido tú: la aprueba otra persona.").waitFor();
      assert.equal(await way.count(), 0);
    });

    open("the story: she uploads it, the other one asks for a change from Inicio, a second version is approved, and both read which is the good one", async (tools) => {
      const { page, enter, ready, company } = tools;
      await ready();
      await page.goto(tools.origin + "/campanas/");
      await page.getByText("Aún no hay piezas").waitFor();
      await upload(page, { original: "cartel-reyes-v1.psd" });
      await page.getByText("Versión 1 subida. Quien la aprueba la ve en su Inicio.").waitFor();
      await shot(page).waitFor();
      assert.deepEqual([await page.getByRole("button", { name: /^Aprobar/ }).count(), await press(page, "Pedir un cambio").count()], [0, 0]);
      await page.getByText("La has subido tú: la aprueba otra persona.").waitFor();

      await enter("marta", "/next/");
      // In Inicio a piece is seen in large, and it is answered there. Its application is one press away too.
      const fromHome = async () => { await page.locator(".ok-turn", { hasText: "Cartel de Reyes" }).first().waitFor(); await page.getByRole("button", { name: "Verlo en grande" }).click(); await page.locator(".ok-layer").getByRole("link", { name: "Abrir en Campañas" }).click(); };
      await fromHome();
      await page.waitForURL(/\/campanas\/\?item=/);
      await shot(page).waitFor();
      await press(page, "Pedir un cambio").click();
      assert.equal(await approves(page).count(), 0, "while a change is written there is no «Aprobar»");
      await page.getByLabel("Qué hay que cambiar").fill("El precio es 12 €, no 21 €");
      await sends(page).click();
      await piece(page).getByText("Enviando…").waitFor();
      assert.equal(await page.getByText("Cambio pedido.").count(), 0, "it is not said before the server has said so");
      await sent(page);
      await page.getByText("Cambio pedido. Quien subió esta versión lo ve en su Inicio.").waitFor();
      assert.equal(await approves(page).count(), 0);

      // For whoever uploaded it, it waits now: the row and what leads say what has to be changed, in the words of whoever asked.
      await enter("nora", "/next/");
      await page.locator(".ok-turn", { hasText: "Mateo pide cambios: «El precio es 12 €, no 21 €»" }).waitFor();
      const asked = page.locator(".ok-lead-talk li");
      assert.deepEqual([await asked.locator("q").innerText(), /^Mateo Lino pide cambios · /.test(await asked.locator("small").innerText()), await asked.count()], ["El precio es 12 €, no 21 €", true, 1]);
      await fromHome();
      await piece(page).locator("q").getByText("El precio es 12 €, no 21 €").waitFor();
      await press(page, "Subir la versión 2").click();
      // What was asked for is still there while the file that answers it is chosen.
      assert.match(await said(box(page).locator(".cam-request")), /Mateo Lino pidió un cambio ?El precio es 12 €, no 21 € /);
      await fill(page, { name: null, file: image("cartel-reyes-v2.png", [30, 120, 40, 255]) });
      assert.equal(await box(page).getByLabel("Nombre del archivo original").inputValue(), "cartel-reyes-v2.png");
      await press(page, "Subir").click();
      await page.getByText("Versión 2 subida.").waitFor();

      await enter("marta", "/campanas/");
      await page.getByRole("link", { name: /Cartel de Reyes/ }).click();
      await shot(page).waitFor();
      await press(page, "Aprobar la versión 2").click();
      await sent(page);
      await page.getByText("Aprobada. La buena es la versión 2.").waitFor();
      for (const who of ["marta", "nora"]) {
        await enter(who, "/campanas/");
        await page.locator('[data-group="approved"]').getByRole("link", { name: /Cartel de Reyes/ }).click();
        assert.match(await said(piece(page).locator(".cam-good")), new RegExp(`^La buena es la versión 2 cartel-reyes-v2\\.png Aprobada por ${who === "marta" ? "ti" : OTHER}, hoy a las `));
      }
      // Whoever did each thing is said by their name, and by nobody's when the portal cannot say it.
      assert.match(await said(piece(page).locator(".ok-layer-hist")), new RegExp(`^ML ${OTHER} aprobó la versión 2 .*Subiste la versión 2 .*cartel-reyes-v2\\.png .*${OTHER} pidió un cambio «?El precio es 12 €, no 21 €»? .*Subiste la versión 1 .*cartel-reyes-v1\\.psd`));
      await enter("marta", "/campanas/");
      await page.route("**/api/bff/v1/people?*", (route) => route.fulfill({ status: 404, json: {} }));
      await page.getByRole("link", { name: /Cartel de Reyes/ }).click();
      await piece(page).getByText("Otra persona subió la versión 2").waitFor();
      await page.unroute("**/api/bff/v1/people?*");
      assert.deepEqual(company.pieces.home({ reads: { has: () => true }, can: { edit: new Set(), approve: new Set() }, person: "" }).items, []);
    });

    open("it is not approved without having seen it: «Aprobar» waits for the picture, and one that does not come is said", async (tools) => {
      const { page, enter, company } = tools, { id } = await made(tools);
      let answer = null, release;
      const held = new Promise((done) => { release = done; });
      await page.route("**/api/campanas/v1/imagen?*", (route) => answer(route));
      answer = async (route) => { await held; return route.abort(); };
      await enter("marta", "/campanas/?item=" + id);
      await page.getByText("Cargando la imagen…").waitFor();
      assert.deepEqual([await approves(page).isDisabled(), await press(page, "Pedir un cambio").isDisabled()], [true, false]);
      release();
      await page.getByText("No se ha podido cargar la imagen. Sin verla no se puede aprobar.").waitFor();
      assert.equal(await approves(page).isDisabled(), true);
      // Something that is not a picture is not one that has been seen.
      answer = (route) => route.fulfill({ status: 200, contentType: "image/jpeg", body: "no" });
      await press(page, "Reintentar").click();
      await page.getByText("No se ha podido cargar la imagen. Sin verla no se puede aprobar.").waitFor();
      answer = (route) => route.fallback();
      await press(page, "Reintentar").click();
      await shot(page).waitFor();
      assert.equal(await approves(page).isDisabled(), false);
      assert.deepEqual(stateOf(company, id), [1, null, null]);
    });

    open("a version that comes while somebody writes does not take their place, their words or the one they were seeing", async (tools) => {
      const { page, enter, company } = tools, { id } = await made(tools), what = page.getByLabel("Qué hay que cambiar");
      await enter("marta", "/campanas/?item=" + id);
      await shot(page).waitFor();
      await press(page, "Pedir un cambio").click();
      await what.fill("Más grande");
      another(company, id);
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.getByText("Ha llegado la versión 2. Lo que ves es la anterior.").waitFor();
      assert.deepEqual([await what.inputValue(), await what.evaluate((field) => field === document.activeElement), await sends(page).isDisabled(), await approves(page).count()], ["Más grande", true, true, 0]);
      await press(page, "Ver la versión 2").first().click();
      await shot(page).waitFor();
      assert.equal(await what.inputValue(), "Más grande");
      await sends(page).click();
      await sent(page);
      await page.getByText("Cambio pedido.", { exact: false }).first().waitFor();
      assert.deepEqual(stateOf(company, id), [2, "changes", "Más grande"]);
    });

    open("whoever decides when it was already late reads what happened, and nothing is written over it", async (tools) => {
      const { page, enter, company, quiet } = tools, { id } = await made(tools), what = page.getByLabel("Qué hay que cambiar");
      await enter("marta", "/campanas/?item=" + id);
      await shot(page).waitFor();
      await press(page, "Pedir un cambio").click();
      await what.fill("Más grande");
      another(company, id);
      await sends(page).click();
      await sent(page);
      await page.getByText("No se ha guardado: ha llegado la versión 2. Mírala antes de decidir. Lo que habías escrito sigue aquí.").waitFor();
      assert.deepEqual([await what.inputValue(), stateOf(company, id)], ["Más grande", [2, null, null]]);
      await press(page, "Ver la versión 2").first().click();
      await press(page, "Volver").click();
      await shot(page).waitFor();
      // Before the other person decides, the page has read all that it was reading, and what is pressed is no longer the second of two quick presses (`resting`, in page.js).
      await quiet();
      company.pieces.decide({ id, n: 2, key: crypto.randomUUID(), decision: "changes", text: "Otra letra" }, "33333333-3333-4333-8333-333333333333");
      await press(page, "Aprobar la versión 2").click();
      await sent(page);
      await page.getByText("Otra persona ha pedido cambios antes.").waitFor();
      await piece(page).locator("q").getByText("Otra letra").waitFor();
      assert.deepEqual([await approves(page).count(), stateOf(company, id)], [0, [2, "changes", "Otra letra"]]);
    });

    // The server does what it was asked, and nobody is told.
    const unheard = async (route) => { await route.fetch(); await route.abort(); };
    open("an answer that is lost does not make two versions nor two decisions, and nobody is told what is not known", async (tools) => {
      const { page, enter, company, ready, origin } = tools, times = { subida: 0, pieza: 0, decision: 0 };
      let lost = () => false;
      await page.route("**/api/campanas/v1/*", async (route) => {
        const what = new URL(route.request().url()).pathname.split("/").at(-1);
        if (route.request().method() !== "POST") return route.fallback();
        times[what] += 1;
        return lost(what, times[what]) ? unheard(route) : route.fallback();
      });
      await ready();
      await page.goto(origin + "/campanas/");
      // The picture arrives, and nobody is told: it is sent again by whoever presses. The version is asked for twice by itself.
      lost = (what, time) => what !== "decision" && time === 1;
      await upload(page, {});
      await box(page).getByText(/^La imagen no ha llegado a tiempo\. No se ha guardado nada/).waitFor();
      await press(page, "Subir").click();
      await page.getByText("Versión 1 subida.").waitFor();
      const { items } = company.pieces.list({ reads: { has: () => true }, can: { edit: new Set(), approve: new Set() }, person: "" }), [{ id }] = items;
      assert.deepEqual([items.length, items[0].n, times], [1, 1, { subida: 2, pieza: 2, decision: 0 }]);

      await enter("marta", "/campanas/?item=" + id);
      await shot(page).waitFor();
      lost = (what) => what === "decision";
      await press(page, "Pedir un cambio").click();
      await page.getByLabel("Qué hay que cambiar").fill("Más grande");
      await sends(page).click();
      await sent(page);
      // It was saved, and what is read then says so.
      await page.getByText("Cambio pedido.", { exact: false }).first().waitFor();
      assert.deepEqual([stateOf(company, id), times.decision], [[1, "changes", "Más grande"], 2]);
    });

    open("what is half written is there after loading the page again, and the next person in this tab does not find it", async (tools) => {
      const { page, enter } = tools, { id } = await made(tools), what = page.getByLabel("Qué hay que cambiar");
      await enter("marta", "/campanas/?item=" + id);
      await press(page, "Pedir un cambio").click();
      await what.fill("Falta la dirección");
      await page.reload();
      await what.waitFor();
      assert.equal(await what.inputValue(), "Falta la dirección");
      await enter("nora", "/campanas/?item=" + id);
      await shot(page).waitFor();
      assert.deepEqual([await what.count(), await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.includes("campaigns")))], [0, []]);
    });

    open("of a file that is not a picture nothing is sent, a large one is made to fit, and what was transparent is white", async (tools) => {
      const { page, company, ready, origin, writes } = tools;
      await ready();
      await page.goto(origin + "/campanas/");
      await press(page, "Subir una pieza").click();
      const file = box(page).getByLabel("Imagen", { exact: true }), original = box(page).getByLabel("Nombre del archivo original"), due = box(page).getByLabel("Para cuándo");
      const missing = () => box(page).locator(".cam-wrong:visible").allInnerTexts(), rest = ["Elige el día.", "Escribe el nombre del archivo original."];
      // All that is missing at the first press, each beside its field, with the first one in hand. It goes when it is filled in.
      await press(page, "Subir").click();
      assert.deepEqual([await missing(), await box(page).locator(".cam-pick .cam-wrong").innerText()], [["Elige una imagen.", "Escribe el nombre de la pieza.", ...rest], "Elige una imagen."]);
      assert.equal(await file.evaluate((node) => node === document.activeElement), true);
      await box(page).getByLabel("Nombre de la pieza").fill("Cartel de Reyes");
      await due.fill("2020-01-01");
      assert.deepEqual(await missing(), ["Elige una imagen.", rest[1]]);
      await press(page, "Subir").click();
      assert.deepEqual(await missing(), ["Elige una imagen.", "Ese día ya ha pasado.", rest[1]]);
      for (const [name, body] of [["cartel-reyes.psd", "8BPS"], ["cartel.png", "<!doctype html><script>alert(1)</script>"]]) {
        await file.setInputFiles({ name, mimeType: "image/png", buffer: Buffer.from(body) });
        await box(page).getByText(`Aquí no se puede abrir «${name}».`, { exact: false }).waitFor();
        assert.equal(await original.inputValue(), name, "its name is the one of the original, most of the times");
      }
      assert.deepEqual(writes.filter((path) => path.startsWith("/api/campanas")), []);
      await fill(page, { file: image("grande.png", [0, 0, 0, 0], 3000, 4000), original: "grande.psd" });
      await press(page, "Subir").click();
      await page.getByText("Versión 1 subida.").waitFor();
      await shot(page).waitFor();
      const [{ picture, id }] = company.pieces.list({ reads: { has: () => true }, can: { edit: new Set(), approve: new Set() }, person: "" }).items, { versions: [{ width, height }] } = company.pieces.detail(id, "", { edit: new Set(), approve: new Set() });
      assert.deepEqual([width * height <= 6_000_000, Math.abs(width / height - 0.75) < 0.001, company.pieces.picture(picture).length < 2_000_000], [true, true, true]);
      const corner = await shot(page).evaluate((img) => { const paper = document.createElement("canvas").getContext("2d"); paper.drawImage(img, 0, 0); return [...paper.getImageData(1, 1, 1, 1).data]; });
      assert.deepEqual(corner, [255, 255, 255, 255]);
    });

    open("whoever may see pieces before there is a client reads what is missing; whoever may not, or not that one, finds nothing", async (tools) => {
      const { page, enter, client, put, api, origin } = tools, waits = page.locator(".cam .ok-state"), statusOf = async (path) => (await api("/api/campanas/v1/" + path)).status;
      await enter("marta", "/campanas/");
      await page.waitForURL("**/_shell/sin-acceso/campaigns/");
      assert.equal(await statusOf("lista"), 403);
      await enter("nora", "/next/");
      await put([all("leer"), { ...all("leer"), role: "admin" }, { ...all("leer", "clientes"), role: "admin" }]);
      await page.goto(origin + "/campanas/");
      await waits.locator("p").waitFor();
      assert.match(await said(waits), /^Primero hace falta un cliente .* Créalo en Clientes y vuelve a Campañas\. Ir a Clientes$/);
      const { id: bakery } = await client(BAKERY), { id: choir } = await client("Coral del Puerto");
      await put([{ ...all("editar"), role: "admin" }, { ...all("leer"), clients: [choir] }, all("aprobar"), { ...all("leer", "clientes"), clients: [choir] }]);
      await page.goto(origin + "/campanas/?client=" + bakery);
      await upload(page, {});
      await page.getByText("Versión 1 subida.").waitFor();
      const item = new URL(page.url()).searchParams.get("item"), { picture } = tools.company.pieces.find(item);
      await enter("marta", "/campanas/?item=" + item);
      await page.getByText("Esa pieza no está, o es de un cliente que no ves.").waitFor();
      assert.doesNotMatch(await page.locator("body").innerText(), /Calamiga|Reyes/);
      assert.deepEqual([await statusOf("pieza?item=" + item), await statusOf("imagen?v=" + picture), await statusOf("lista")], [404, 404, 200]);
    });

    /** Marta may see a piece of the bakery and one of the choir. `take`: from another computer the owner leaves her with these clients. */
    async function losing(tools) {
      const { page, client, origin } = tools, { client: bakery, id } = await made(tools), { id: choir } = await client("Coral del Puerto");
      await page.goto(origin + "/campanas/?client=" + choir);
      await press(page, "Subir una pieza").click();
      await box(page).getByLabel("Cliente").selectOption({ label: "Coral del Puerto" });
      await fill(page, { name: "Programa de enero" });
      await press(page, "Subir").click();
      await page.getByText("Versión 1 subida.").waitFor();
      const cookie = (await fetch(origin + "/__entrar?quien=dueno", { redirect: "manual" })).headers.getSetCookie().map((one) => one.split(";")[0]).join("; "), { csrf_token: csrf } = await (await fetch(origin + "/auth/session", { headers: { cookie } })).json();
      const owner = await firstDay(async (url, method = "GET", body) => { const answer = await fetch(origin + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf }, ...(body && { body: JSON.stringify(body) }) }); return { status: answer.status, body: await answer.json() }; });
      const take = (clients) => owner.put([all("leer"), all("aprobar"), all("leer", "clientes")].map((one) => ({ ...one, clients })));
      await take([bakery, choir]);
      const fails = (what) => page.route(what, (route) => route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }));
      return { id, bakery, choir, take, fails, back: () => page.evaluate(() => dispatchEvent(new Event("focus"))), notice: page.locator(".cam-says").last(), row: page.getByRole("link", { name: /Cartel de Reyes/ }), hers: async () => /Calamiga|Reyes/.test(await page.evaluate(() => [...document.querySelectorAll(".cam, .cam-layer")].map((node) => node.textContent).join(" "))) };
    }
    const LIST = "**/api/campanas/v1/lista?*", PIECE = "**/api/campanas/v1/pieza?*", NAMES = "**/api/bff/v1/my-clients", OLD = "No se ha podido poner al día lo que ves. Puede haber cambiado algo.", NAMELESS = "No se han podido leer los nombres de los clientes.";

    open("a client that is taken away leaves the page that was open, whatever else cannot be read, and what could not be read is said", async (tools) => {
      const { page, enter } = tools, { bakery, choir, take, fails, back, notice, row, hers } = await losing(tools);
      await enter("marta", "/campanas/");
      await row.waitFor();
      // Only the list is on screen, and it cannot be read again.
      await fails(LIST);
      await back();
      await notice.getByText(OLD).waitFor();
      assert.equal(await row.count(), 1);
      await page.unroute(LIST);
      // The list arrives and the names do not.
      await fails(NAMES);
      await take([choir]);
      await back();
      await row.waitFor({ state: "detached" });
      assert.deepEqual([await hers(), await notice.innerText()], [false, NAMELESS]);
      assert.match(await said(page.locator(".cam-page")), /Programa de enero/);
      await page.unroute(NAMES);
      await take([bakery, choir]);
      await back();
      await row.waitFor();
      assert.equal(await notice.isVisible(), false);
      // With the piece open: while the list has it, it stays and it is said. When the list does not, it goes.
      await row.click();
      await shot(page).waitFor();
      await fails(PIECE);
      await back();
      await notice.getByText(OLD).waitFor();
      assert.equal(await shot(page).count(), 1);
      await fails(NAMES);
      await take([choir]);
      await back();
      await page.getByText("No se ha podido leer esta pieza.").waitFor();
      assert.equal(await hers(), false);
      await page.unroute(PIECE);
      await press(page, "Reintentar").click();
      await page.getByText("Esa pieza no está, o es de un cliente que no ves.").waitFor();
      assert.equal(await notice.innerText(), NAMELESS);
      // Without any, it is not a failure: the portal says it.
      await take(null);
      await back();
      await page.waitForURL("**/_shell/sin-acceso/campaigns/");
    });

    open("an answer that never comes does not leave the page as it was for ever", async (tools) => {
      const { page, enter } = tools, { choir, take, back, row, hers } = await losing(tools);
      await page.clock.install();
      await enter("marta", "/campanas/");
      await row.waitFor();
      let held = 0;
      await page.route(LIST, (route) => { if (++held > 1) return route.fallback(); });
      await row.click();
      await take([choir]);
      await shot(page).waitFor({ state: "detached" });
      await page.clock.fastForward(31_000);
      await page.getByText("No se han podido leer las piezas.").waitFor();
      assert.equal(await hers(), false);
      await back();
      await page.getByText("Esa pieza no está, o es de un cliente que no ves.").waitFor();
      assert.equal(await hers(), false);
    });

    open("six seconds to take it back, a double click decides once, and the next one waits to be asked for", async (tools) => {
      const { page, enter, company } = tools, { client, id } = await made(tools), what = page.getByLabel("Qué hay que cambiar"), title = piece(page).locator("#cam-title"), decided = () => tools.writes.filter((path) => path.endsWith("/decision")).length;
      const db = company.pieces, { made_by: uploader } = db.find(id), first = db.detail(id, uploader, { edit: new Set(), approve: new Set() }).versions[0];
      const add = (name, due) => { const one = { id: crypto.randomUUID(), picture: crypto.randomUUID() }; db.keep({ id: one.picture, client, small: { bytes: db.small(first.picture) }, picture: { bytes: db.picture(first.picture), width: first.width, height: first.height } }, uploader); db.make({ ...one, name, client, due, file: name + ".psd" }, uploader); return one.id; };
      const card = add("Tarjeta", "2027-01-08");
      await enter("marta", "/campanas/");
      await page.getByRole("heading", { name: "Te esperan dos piezas" }).waitFor();
      await page.getByRole("link", { name: /Cartel de Reyes/ }).click();
      await piece(page).getByText("1 de 2").waitFor();
      await shot(page).waitFor();
      await approves(page).dblclick();
      await press(page, "Deshacer").waitFor();
      assert.deepEqual([await title.innerText(), decided(), stateOf(company, id)], ["Cartel de Reyes", 0, [1, null, null]], "nothing is sent yet, and the second press opens nothing");
      await press(page, "Deshacer").click();
      await approves(page).waitFor();
      await press(page, "Pedir un cambio").click();
      await what.fill("Más grande");
      await sends(page).click();
      await page.keyboard.press("Control+z");
      assert.equal(await what.inputValue(), "Más grande", "its words come back where they were");
      await sends(page).click();
      await page.waitForTimeout(700);
      await piece(page).getByRole("button", { name: /Siguiente\s*Tarjeta/ }).click();
      await piece(page).getByText("2 de 2").waitFor();
      assert.equal(await title.innerText(), "Tarjeta");
      // The one before is still on its way, also with the piece closed.
      await page.keyboard.press("Escape");
      await piece(page).waitFor({ state: "detached" });
      assert.equal(await press(page, "Deshacer").count(), 1);
      await sent(page);
      await page.getByText("Cambio pedido: Cartel de Reyes").waitFor();
      await page.getByRole("heading", { name: "Te espera una pieza" }).waitFor();
      assert.deepEqual([stateOf(company, id), stateOf(company, card), decided()], [[1, "changes", "Más grande"], [1, null, null], 1]);
      // With forty, all of them are there, and nothing is wider than the window.
      for (let i = 0; i < 40; i++) add("Folleto " + i, "2027-01-09");
      await page.reload();
      await page.getByRole("heading", { name: "Te esperan 41 piezas" }).waitFor();
      assert.deepEqual([await page.locator('[data-group="mine"] li').count(), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)], [41, true]);
    });

    open("a piece uploaded by mistake is withdrawn by whoever uploaded it, and whoever comes second reads what has happened", async (tools) => {
      const { page, enter, company } = tools, { client, id } = await made(tools), db = company.pieces, { made_by: uploader } = db.find(id), OTHERS = "33333333-3333-4333-8333-333333333333";
      const take = press(page, "Retirar la pieza"), asked = page.getByText("¿Retirar «Cartel de Reyes», de " + BAKERY + "?"), there = () => [db.find(id) !== null, db.withdrawals().length];
      const add = adding(company, { client, id });
      // It asks first, saying which one and whose. The second of two quick presses is not the answer.
      await take.dblclick();
      await asked.waitFor();
      assert.equal(await press(page, "Deshacer").count(), 0);
      await page.keyboard.press("Escape");
      await press(page, "Subir la versión 2").waitFor();
      // And it can be taken back for six seconds.
      await withdraw(page);
      await press(page, "Deshacer").click();
      await page.getByText("«Cartel de Reyes» sigue en Campañas.").waitFor();
      assert.deepEqual(there(), [true, 0]);
      await withdraw(page);
      await sent(page);
      await page.getByText("Retirada: Cartel de Reyes").waitFor();
      await page.getByRole("heading", { name: "Aún no hay piezas" }).waitFor();
      assert.deepEqual([there(), await piece(page).count(), new URL(page.url()).search], [[false, 1], 0, ""]);

      // The answer is lost twice, and it is done once: the same press once more says that it was.
      const card = add("Tarjeta"), sign = add("Rótulo"), menu = add("Carta"), cover = add("Sobre");
      let times = 0;
      await page.route("**/api/campanas/v1/retirada", (route) => (++times > 2 ? route.fallback() : unheard(route)));
      await enter("nora", "/campanas/?item=" + card);
      await withdraw(page);
      await sent(page);
      await page.getByText("Retirada: Tarjeta").waitFor();
      assert.deepEqual([db.withdrawals().length, times], [2, 3]);
      await page.unroute("**/api/campanas/v1/retirada");
      // Somebody has approved it while she was being asked: it stays.
      await enter("nora", "/campanas/?item=" + sign);
      await take.click();
      db.decide({ id: sign, n: 1, key: crypto.randomUUID(), decision: "approve" }, OTHERS);
      await page.waitForTimeout(700);
      await take.click();
      await sent(page);
      await page.getByText("No se ha retirado: Otra persona la ha aprobado antes. Si está mal, sube otra versión.").waitFor();
      await page.getByText("La buena es la versión 1").waitFor();
      assert.deepEqual([await take.count(), db.withdrawals().length], [0, 2]);

      // Whoever was deciding on it reads why it is not there.
      await enter("marta", "/campanas/?item=" + menu);
      await shot(page).waitFor();
      assert.equal(await take.count(), 0, "nobody else is offered it");
      await approves(page).click();
      db.withdraw({ id: menu, n: 1 }, uploader);
      await sent(page);
      await page.getByText("Carta: la ha retirado quien la subió. No se ha enviado nada.").waitFor();
      assert.deepEqual([await piece(page).count(), await page.getByRole("link", { name: /Carta/ }).count()], [0, 0]);

      // Nothing arrives, and meanwhile whoever pressed no longer sees its client: the piece is still there, and nobody says that it went.
      await enter("nora", "/campanas/?item=" + cover);
      const { id: choir } = await tools.client("Coro Marea"), sees = (clients) => tools.put([{ ...all("leer"), role: "admin", clients }]);
      await shot(page).waitFor();
      await page.route("**/api/campanas/v1/retirada", (route) => route.abort());
      await withdraw(page);
      await sees([choir]);
      await sent(page);
      await page.getByText("Sobre: no ha llegado la respuesta y no se sabe si se ha guardado. Ya no puedes abrir esa pieza.").waitFor();
      assert.deepEqual([db.find(cover) !== null, db.withdrawals().length, await page.getByText("Retirada").count(), await page.getByText("la ha retirado").count()], [true, 3, 0, 0]);
    });

    open("whoever was going to approve a piece that is withdrawn reads it once in Inicio, in its place; whoever withdrew it, or no longer has that client, does not", async (tools) => {
      const { page, enter, company } = tools, one = await made(tools), db = company.pieces, { made_by: uploader } = db.find(one.id), add = adding(company, one), card = add("Tarjeta", "2027-01-05"), menu = add("Carta"), { id: choir } = await tools.client("Coro Marea");
      const turns = page.locator(".ok-turns .ok-turn"), names = async () => (await turns.locator("b").allInnerTexts()), row = (name) => turns.filter({ hasText: name }), heading = (text) => page.getByRole("heading", { name: text, exact: true }), lead = page.locator(".ok-lead"), TOLD = /^\p{L}+ lo retiró a las \d{1,2}:\d{2}$/u;
      const line = (name) => row(name).locator(".ok-row-context > span").first(), hour = (id) => new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "numeric", minute: "2-digit" }).format(db.withdrawals().find((gone) => gone.id === id).made_at);
      const home = async (who = "marta", path = "/next/") => { await enter(who, path); await homeReady(page); };
      const ALL = ["Cartel de Reyes", "Tarjeta", "Carta"];
      await home();
      await heading("Te esperan tres cosas").waitFor();
      assert.deepEqual(await names(), ALL);

      // Nora withdraws the first one, and Marta reads it where it was. It is not one more, and the next one leads.
      await enter("nora", "/campanas/?item=" + one.id);
      await withdraw(page);
      await sent(page);
      await page.getByText("Retirada: Cartel de Reyes").waitFor();
      await home("nora");
      assert.equal(await row("Cartel de Reyes").count(), 0, "whoever withdrew it is told nothing");
      await home();
      await heading("Te esperan dos cosas").waitFor();
      assert.deepEqual([await names(), (await line("Cartel de Reyes").innerText()).endsWith(" " + hour(one.id)), await row("Cartel de Reyes").locator("img:not(.ok-face img, .ok-client-mark img)").count()], [ALL, true, 0]);
      assert.match(await line("Cartel de Reyes").innerText(), TOLD);
      if (wide) await lead.getByRole("heading", { name: /^Tarjeta/ }).waitFor();
      // She leaves it, and the next time it is not there.
      await row("Cartel de Reyes").scrollIntoViewIfNeeded();
      await page.waitForTimeout(1300);
      assert.equal(await row("Cartel de Reyes").count(), 1);
      await home("marta");
      assert.deepEqual(await names(), ["Tarjeta", "Carta"]);

      // With Inicio open, another one is withdrawn. She opens it: there is nothing to do with it, and the next time it has gone too, also by its address.
      db.withdraw({ id: card, n: 1 }, uploader);
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await line("Tarjeta").filter({ hasText: "lo retiró" }).waitFor();
      assert.deepEqual(await names(), ["Tarjeta", "Carta"]);
      // A press just after the list has changed by itself is for nobody (work-controls.js).
      await page.waitForTimeout(700);
      await row("Tarjeta").getByRole("link").click();
      await lead.getByRole("heading", { name: "Tarjeta", exact: true }).waitFor();
      assert.match(await said(lead.locator(".ok-lead-talk")), new RegExp(`(^|\\s)\\p{L}+.* lo retiró a las ${hour(card)}$`, "u"));
      assert.deepEqual([await lead.getByRole("button").count(), await lead.locator("a:not(.ok-lead-of a)").count(), new URL(page.url()).searchParams.get("abre")], [0, 0, "app:campaigns:withdrawn:" + card]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      const address = new URL(page.url());
      await home("marta", address.pathname + address.search);
      assert.deepEqual([await names(), await page.getByText("Ya no está en tu lista").count(), new URL(page.url()).search], [["Carta"], 0, ""]);

      // The client is taken from her before she comes: nothing says that it was withdrawn. It is what she has now that counts.
      await enter("nora", "/next/");
      const sees = (clients) => tools.put([{ ...all("leer"), clients }]);
      await sees([choir]);
      db.withdraw({ id: menu, n: 1 }, uploader);
      await home();
      assert.deepEqual([await turns.count(), await page.getByText("retiró").count()], [0, 0]);
      await enter("nora", "/next/");
      await sees("*");
      await home();
      await heading("No te espera nada").waitFor();
      assert.match(await line("Carta").innerText(), TOLD);
      assert.deepEqual([await names(), company.pieces.withdrawals().length], [["Carta"], 3]);
    });

    if (!wide) open("on a phone what decides is at hand, over the field when the keyboard is open, and nothing is wider than the screen", async (tools) => {
      const { page, enter } = tools, { id } = await made(tools), at = (place) => place.evaluate((node) => { const { top, bottom, height } = node.getBoundingClientRect(); return { top, bottom, height }; });
      const fits = async (where) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, where);
      await enter("marta", "/campanas/?item=" + id);
      await shot(page).waitFor();
      const { bottom, height } = await at(approves(page));
      assert.deepEqual([bottom <= 844, bottom > 760, height >= 44], [true, true, true], "at the foot of the screen, without scrolling");
      await fits("the piece");
      await press(page, "Pedir un cambio").click();
      const what = page.getByLabel("Qué hay que cambiar");
      await keyboard(page, 480);
      const send = await at(sends(page)), field = await at(what);
      assert.deepEqual([field.bottom <= send.top, field.top > 0, send.bottom <= 480], [true, true, true], "under the field, and both over the keyboard");
      await what.fill("Más grande");
      await sends(page).tap();
      await sent(page);
      await page.getByText("Cambio pedido.", { exact: false }).first().waitFor();
      await keyboard(page);
      await press(page, "Cerrar").click();
      await page.getByRole("link", { name: /Cartel de Reyes/ }).waitFor();
      await fits("the list");
      await enter("nora", "/campanas/");
      await press(page, "Subir una pieza").click();
      assert.equal((await at(press(page, "Subir"))).top < 80, true, "what sends the form is at the top, where no keyboard reaches");
      assert.equal(await page.getByText("arrástrala").isVisible(), false, "there is nothing to drag with a finger");
      await fits("the form");
    });
  });
}
