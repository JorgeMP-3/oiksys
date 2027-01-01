// `pnpm start` as a person meets it, in a real browser: signed in as the owner, with their home page, the brand in its
// corner, a menu that leads somewhere, and the example tool showing its clients inside the portal. pnpm test start
// builds the portal and the tool first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { get } from "node:http";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { inspectTree } from "../test-support/previous-look.mjs";
import { checkAppearance } from "../test-support/previous-look-browser.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function start(t, script = "start") {
  const child = spawn("pnpm", [script], { cwd: ROOT, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  t.after(() => { try { process.kill(-child.pid, "SIGTERM"); } catch { /* it had already ended */ } });
  return new Promise((resolve, reject) => {
    let output = "";
    const late = setTimeout(() => reject(new Error(`It did not start in 60 seconds:\n${output}`)), 60_000);
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => {
      output += chunk;
      const address = output.match(/^OikSys is ready: (http:\/\/[^\s/]+)/m)?.[1];
      if (address) { clearTimeout(late); resolve(address); }
    });
    child.on("exit", () => { clearTimeout(late); reject(new Error(`It ended before it was ready:\n${output}`)); });
  }).then(async address => {
    await t.test("the default look in a fresh browser", t => checkAppearance(t, address));
    return address;
  });
}

/** What the server answers to a browser that came by https://demo.example.test, through a proxy that says so. */
async function fromProxy(address, path, cookie = "") {
  const { statusCode, headers, body } = await new Promise((resolve, reject) => {
    get(address + path, { headers: { host: "demo.example.test", "x-forwarded-proto": "https", accept: "text/html", cookie } }, (answer) => {
      let text = "";
      answer.setEncoding("utf8").on("data", (chunk) => { text += chunk; }).on("end", () => resolve({ statusCode: answer.statusCode, headers: answer.headers, body: text }));
    }).on("error", reject);
  });
  // The first visit signs in and comes back to the same page.
  return statusCode === 302 && !cookie ? fromProxy(address, path, headers["set-cookie"][0].split(";")[0]) : { headers, body };
}

test("pnpm start: the owner's home page and the example tool with its clients", async (t) => {
  const address = await start(t);
  await t.test("the published example tool has no retired design", async () => {
    const { files, problems } = await inspectTree(fileURLToPath(new URL("../example/dist/", import.meta.url)));
    assert.ok(files.has("index.html"));
    assert.deepEqual(problems, []);
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  // What the browser complains about counts: a file it does not let a page load only shows there.
  async function open(path, viewport) {
    const context = await browser.newContext({ viewport, locale: "es-ES" }), page = await context.newPage(), complaints = [];
    page.setDefaultTimeout(30_000);
    page.on("console", (message) => { if (message.type() === "error") complaints.push(`${message.text()} ${message.location().url}`); });
    page.on("pageerror", (error) => complaints.push(error.message));
    await page.goto(address + path);
    return { page, complaints, close: () => context.close() };
  }

  await t.test("the first visit is the home page of Olga Ejemplo, the owner", async () => {
    const { page, complaints, close } = await open("/", { width: 1280, height: 850 });
    await page.getByRole("heading", { name: "Inicio", level: 1 }).waitFor();
    await page.locator(".ok-row").first().waitFor();
    assert.equal(new URL(page.url()).pathname, "/next/");
    const session = await page.evaluate(async () => (await fetch("/auth/session")).json());
    assert.deepEqual([session.authenticated, session.user.display_name, session.user.is_owner], [true, "Olga Ejemplo", true]);
    assert.deepEqual(complaints, []);
    await close();
  });

  const SIZES = [["a computer", { width: 1280, height: 850 }], ["a phone", { width: 390, height: 844 }]];
  for (const [name, viewport] of SIZES)
    await t.test(`it opens with the look of OikSys and its brand at the top left, with the company under it, on ${name}`, async () => {
      const { page, close } = await open("/", viewport);
      const brand = page.locator(viewport.width < 960 ? ".ok-crown .ok-brand" : ".ok-topbar .ok-brand");
      await brand.waitFor();
      const seen = await brand.evaluate((link) => {
        const box = (node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
        const [mark, wordmark, company] = [".ok-brand-mark", ".ok-brand-name", ".ok-brand-company"].map((piece) => link.querySelector(piece));
        return { boxes: [mark, wordmark, company].map(box), name: wordmark.getAttribute("aria-label"), company: company.textContent, theme: document.documentElement.dataset.okTheme, wide: document.documentElement.scrollWidth > innerWidth };
      });
      assert.deepEqual([seen.theme, seen.name, seen.company, seen.wide], ["oiksys", "OikSys", "Empresa Ejemplo", false]);
      for (const { left, top, right, bottom } of seen.boxes) assert.ok(left >= 0 && top >= 0 && right <= viewport.width / 2 + 60 && bottom <= 110 && right > left && bottom > top, JSON.stringify(seen.boxes));
      const [, wordmark, company] = seen.boxes;
      assert.ok(company.top >= wordmark.bottom, "the company goes under OikSys");
      await close();
    });

  await t.test("nothing of the menu nor of Todo leads to an error", async () => {
    const { page, close } = await open("/next/todo/", { width: 1280, height: 850 });
    const entries = await page.locator(".ok-topbar a[href], .ok-all a[href]").evaluateAll((links) => links.map((link) => [link.textContent.trim(), link.href]));
    assert.ok(["Plane", "Anuncios", "CRM", "Tableros"].every((name) => entries.some(([label]) => label.startsWith(name))), JSON.stringify(entries));
    const wrong = [];
    for (const [label, href] of entries) {
      const answer = await page.goto(href).catch((error) => ({ status: () => error.message.split("\n")[0] }));
      if (answer.status() !== 200) wrong.push(`${label}: ${answer.status()}`);
    }
    assert.deepEqual(wrong, []);
    // An application that is not here says so inside the frame, with the bar still at hand.
    await page.goto(address + "/crm/");
    await page.getByText("Aquí se abre CRM").waitFor();
    await page.locator(".ok-topnav").getByRole("link", { name: "Inicio", exact: true }).waitFor();
    await close();
  });

  await t.test("behind a proxy with https, a tool may still be shown in its page and Plane is at the same address", async () => {
    const tool = await fromProxy(address, "/m/ejemplo/"), home = await fromProxy(address, "/next/"), policy = tool.headers["content-security-policy"];
    assert.match(policy, /frame-src https:\/\/demo\.example\.test\/m\/ejemplo\//);
    assert.ok(!policy.includes("http://"), policy);
    assert.match(home.body, /<script type="application\/json" id="ok-data">[^<]*"plane":"https:\/\/demo\.example\.test"/);
  });

  for (const [name, viewport] of SIZES)
    await t.test(`the example tool shows its clients inside the portal, on ${name}`, async () => {
      const { page, complaints, close } = await open("/m/ejemplo/", viewport);
      const rows = page.frameLocator("main iframe").locator("tbody tr");
      // The three clients of the owner, each with what Anuncios and the CRM answer.
      await rows.nth(2).getByText("contactos").first().waitFor();
      const clients = await (await page.request.get(address + "/api/bff/v1/clientes")).json();
      assert.deepEqual(await rows.locator("td:first-child").allTextContents(), clients.clients.map((client) => client.name));
      assert.equal(clients.clients.length, 3);
      assert.match(await rows.first().innerText(), /318 resultados[^]*214 contactos/);
      assert.ok(await rows.first().locator("td").first().evaluate((cell) => { const { left, right } = cell.getBoundingClientRect(); return left >= 0 && right <= innerWidth; }), "the name is in view");
      assert.deepEqual(complaints, []);
      await close();
    });
});

test("pnpm start:workshop serves the portal and enforces the workshop directory", async t => {
  const baseURL = await start(t, "start:workshop");
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const first = "Librería Papel de Río", other = "Café de la Plazuela";
  const absent = /\bPlane\b|conectar correo|gestor de contraseñas|bandeja|planificador/i;
  async function pictures(page, name, mobile) {
    const directory = process.env.OIKSYS_WORKSHOP_SCREENSHOTS;
    if (!directory) return;
    await page.evaluate(() => document.fonts.ready);
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme });
      await page.waitForFunction(mode => document.documentElement.dataset.okMode === mode, colorScheme);
      const path = join(directory, `workshop-${name}-${mobile ? "phone" : "desktop"}-${colorScheme}.png`);
      await page.screenshot({ path, fullPage: true, animations: "disabled" });
    }
  }

  const visit = async (mobile, who, task) => {
    const context = await browser.newContext({ baseURL, locale: "es-ES", isMobile: mobile, hasTouch: mobile,
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 850 } });
    const page = await context.newPage(), failures = [];
    page.on("pageerror", error => failures.push(error.message));
    page.on("response", r => {
      const { pathname } = new URL(r.url());
      // Nobody may read what is known of a client until somebody gives it, not even the owner: the page asks, and is told so.
      if (r.status() >= 400 && !(r.status() === 403 && /^\/api\/bff\/v1\/clients\/cl_[0-9a-z]{26}\/(context|proposed-texts|colleagues)$/.test(pathname))) failures.push([r.status(), pathname]);
    });
    page.on("request", r => {
      const url = new URL(r.url());
      if (url.origin !== baseURL || /^\/api\/(sections|equipo|anuncios|reception|agentes)\//.test(url.pathname)) failures.push(url.pathname);
    });
    const open = async path => {
      await page.goto(path, { waitUntil: "networkidle" });
      assert.doesNotMatch(await page.locator("body").innerText(), absent);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    try {
      await open(who === "dueno" ? "/" : "/__entrar?quien=" + who);
      const session = await (await page.request.get("/auth/session")).json();
      assert.deepEqual(session.installed, { plane: false, correo: false, vault: false });
      assert.equal(session.login_propio, true);
      assert.equal(session.user.can_manage_roles, who === "dueno");
      assert.ok(await page.getByText("Taller Veta", { exact: true }).first().count());
      await task(page, open, session.user);
      assert.deepEqual(failures, []);
    } finally { await context.close(); }
  };
  for (const mobile of [false, true]) {
    const device = mobile ? "phone" : "computer";
    for (const who of ["dueno", "empleado", "invitado"]) await t.test(who + " on a " + device, async () => {
      await visit(mobile, who, async (page, open, user) => {
        const owner = who === "dueno", guest = who === "invitado";
        assert.equal(user.is_guest, guest);
        await pictures(page, owner ? "owner" : guest ? "guest" : "employee", mobile);
        if (!owner) {
          for (const path of ["/equipo/", "/api/admin/roles", "/api/admin/membership"])
            assert.equal((await page.request.get(path)).status(), 403, path);
          assert.equal(await page.locator('a[href="/equipo/"]').count(), 0);
        }
        if (guest) {
          assert.equal(await page.locator("[data-ok-rail-open]:visible").count(), 0);
          assert.match(await page.locator("main").innerText(), /Clara Prado/);
          for (const path of ["/api/bff/v1/my-clients", "/api/bff/v1/my-tools"])
            assert.equal((await page.request.get(path)).status(), 403, path);
          assert.equal((await page.request.get("/m/cortes/")).status(), 404);
          await page.getByRole("button", { name: "Salir" }).click();
          await page.getByRole("link", { name: /^Entrar/ }).first().waitFor();
          assert.doesNotMatch(await page.locator("body").innerText(), absent);
          return;
        }
        const clients = (await (await page.request.get("/api/bff/v1/my-clients")).json()).clients;
        assert.equal(clients.length, owner ? 3 : 1);
        assert.equal(clients.some(c => c.name === other), owner);
        const client = clients.find(c => c.name === first);
        // Inicio has their clients and Clientes too: each one once.
        for (const [path, clientOf] of [["/next/", ".ok-theirs li"], ["/next/clientes/", ".ok-client"]]) {
          if (path !== "/next/") await open(path);
          await page.locator(clientOf).first().waitFor();
          // The one that Clientes shows first has its name in the title too.
          assert.equal(await page.locator(clientOf).getByText(first, { exact: true }).count(), 1);
          assert.equal(await page.locator(clientOf).getByText(other, { exact: true }).count(), Number(owner));
        }
        await open("/next/clientes/?cliente=" + client.id);
        // Who has no application of the client can still take its reference.
        await page.getByRole("button", { name: "Más de este cliente", exact: true }).click();
        await page.locator('.ok-menu-list [role="menuitem"], .ok-choices-list button').filter({ hasText: "Copiar enlace", visible: true }).waitFor();
        await page.keyboard.press("Escape");
        await open("/next/noticias/");
        await open("/next/perfil/");
        await open("/next/herramientas/");
        await open("/m/cortes/");
        const frame = page.frameLocator("main iframe");
        await frame.getByLabel("Número de piezas").fill("5");
        assert.match(await frame.locator("output").innerText(), /4\s*m/);
        if (owner) {
          await open("/equipo/");
          await pictures(page, "admin", mobile);
          for (const view of ["", "?ver=puestos", "?ver=registro", "?ver=ajustes"]) {
            await open("/equipo/" + view);
            assert.doesNotMatch(await page.locator("main").innerText(), absent);
          }
        }
      });
    });
  }
  await t.test("a directory grant opens only a client's name and reference without granting app data", async () => {
    await visit(true, "empleado", async employee => {
      const added = "Mercería del Paseo";
      const names = async () => (await (await employee.request.get("/api/bff/v1/my-clients")).json()).clients.map(c => c.name);
      await visit(true, "dueno", async (admin, go) => {
        const created = await admin.request.get("/auth/session").then((r) => r.json()).then(({ csrf_token }) => admin.request.post("/api/admin/client-registry", { headers: { "x-csrf-token": csrf_token }, data: { name: added } }));
        assert.ok(created.ok());
        assert.deepEqual(await names(), [first]);
        await go("/equipo/?ver=puestos&abre=carpentry");
        const panel = admin.locator(".ok-panel"), dialog = admin.locator("dialog[open]");
        assert.doesNotMatch(await panel.innerText(), /Anuncios|CRM|Tableros|Recepción|Agentes|MCP/);
        await panel.getByRole("button", { name: "Dar otra aplicación" }).click();
        await dialog.locator("select").selectOption({ label: "Clientes" });
        await dialog.getByLabel(added).check();
        await dialog.getByRole("button", { name: "Dar un permiso" }).click();
        await admin.getByText("Permiso dado").waitFor();
      });
      assert.deepEqual(await names(), [first, added]);
      const { apps } = await (await employee.request.get("/api/bff/v1/my-permissions")).json();
      for (const app of apps.filter(app => app.id === "crm" || app.id === "anuncios"))
        assert.deepEqual(app.actions.leer, { all: false, clients: [] });
      assert.equal(apps.find(app => app.id === "clientes").actions.leer.clients.length, 2);
    });
  });
  await t.test("saved links show a way back when access is denied or the service is absent", async () => {
    const context = await browser.newContext({ baseURL, locale: "es-ES", isMobile: true, hasTouch: true,
      viewport: { width: 390, height: 844 } });
    try {
      const page = await context.newPage();
      await page.goto("/__entrar?quien=empleado", { waitUntil: "networkidle" });
      for (const [url, status, heading] of [["/equipo/", 403, "No tienes permiso para entrar aquí"], ["/next/unknown/", 404, "Esta página no existe"]]) {
        assert.equal((await page.goto(url)).status(), status);
        assert.equal(await page.getByRole("heading", { level: 1 }).innerText(), heading);
        assert.equal(await page.locator(".ok-outside a.ok-btn").isVisible(), true);
        assert.doesNotMatch(await page.locator("body").innerText(), absent);
      }
    } finally { await context.close(); }
  });

  const person = (page, name) => page.locator(".adp-row .ok-row-main").filter({ hasText: name });
  await t.test("an administrator can invite a team member or guest and close an existing member's access", async () => {
    await visit(false, "empleado", async employee => {
      await visit(false, "dueno", async (admin, go) => {
        const panel = admin.getByRole("article"), dialog = admin.locator("dialog[open]");
        const invite = async (name, mail, role, description) => {
          await go("/equipo/");
          await admin.getByLabel("Un correo", { exact: true }).fill(mail);
          await admin.getByRole("button", { name: "Invitar" }).click();
          await dialog.getByLabel("Nombre").fill(name);
          assert.equal(await dialog.getByLabel("Correo").inputValue(), mail);
          await dialog.getByLabel("Puesto").selectOption(role);
          await dialog.getByRole("button", { name: "Enviar invitación" }).click();
          await person(admin, name).and(admin.locator('[aria-current="true"]')).waitFor();
          await panel.getByRole("heading", { name: name.split(" ")[0] + " aún no ha entrado", level: 2 }).waitFor();
          assert.match(await panel.locator(".adp-lin").innerText(), description);
        };
        await invite("Sara Jara", "sara@veta.example", "carpentry", /^Carpintería\./);
        await invite("Inés Oliva", "ines@veta.example", "client", /^Es de fuera del equipo\./);
        await person(admin, "Mateo Lino").click();
        await panel.getByRole("button", { name: "Se va de la empresa" }).click();
        await panel.getByRole("heading", { name: "Mateo se va" }).waitFor();
        await panel.getByRole("button", { name: "Quitarle el acceso" }).click();
        await panel.getByText("Mateo Lino ya no entra en OikSys").waitFor();
        await admin.getByRole("button", { name: "Devolverle el acceso" }).waitFor();
      });
      assert.equal((await employee.request.get("/auth/session")).status(), 401);
      assert.equal((await employee.request.get("/api/bff/v1/my-clients")).status(), 401);
    });
  });
  await t.test("an unclassified person has no inherited access until classified by the owner", async () => {
    await visit(false, "pendiente", async (page, open, user) => {
      assert.equal(user.is_guest, true);
      assert.equal((await page.request.get("/api/bff/v1/my-clients")).status(), 403);
      await visit(false, "dueno", async (admin, go, owner) => {
        assert.equal(owner.is_owner, true);
        await go("/equipo/");
        const panel = admin.getByRole("article");
        await person(admin, owner.display_name).click();
        await panel.getByRole("button", { name: "Cambiar tu puesto" }).waitFor();
        // No departure, change of membership or menu with either action for the owner.
        assert.deepEqual(await panel.locator(".adp-one").getByRole("button").allInnerTexts(), ["Cambiar tu puesto"]);
        const { csrf_token } = await (await admin.request.get("/auth/session")).json();
        const headers = { "x-csrf-token": csrf_token };
        assert.equal((await admin.request.post("/api/admin/identities", { headers, data: { orden: "desactivar", user_id: owner.id } })).status(), 403);
        assert.equal((await admin.request.put("/api/admin/membership", { headers, data: { user_id: owner.id, member_type: "client" } })).status(), 400);
        await person(admin, "Bruno Olmo").click();
        await panel.getByRole("heading", { name: "¿Bruno Olmo es del equipo?" }).waitFor();
        // The workshop offers just one role. Interrupt that second write after the real membership change.
        await admin.route("**/api/admin/roles", route => route.request().method() === "PUT" ? route.abort() : route.continue());
        const interrupted = admin.waitForEvent("requestfailed", request => request.method() === "PUT" && request.url().endsWith("/api/admin/roles"));
        await panel.getByRole("button", { name: /^Es del equipo/ }).click();
        assert.deepEqual((await interrupted).postDataJSON(), { user_id: user.id, role: "carpentry" });
        await go("/equipo/");
        await person(admin, "Bruno Olmo").click();
        await panel.getByRole("heading", { name: "Bruno es del equipo y no tiene puesto" }).waitFor();
        await panel.getByRole("button", { name: "Darle un puesto" }).waitFor();
      });
      await open("/next/");
      const current = (await (await page.request.get("/auth/session")).json()).user;
      assert.deepEqual([current.is_guest, current.role, current.can_manage_roles], [false, null, false]);
      assert.deepEqual((await (await page.request.get("/api/bff/v1/my-clients")).json()).clients, []);
    });
  });
});
