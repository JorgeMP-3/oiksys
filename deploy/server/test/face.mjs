// Entering with the face, the fingerprint or the PIN of a device, in Chromium with a device that it pretends. The key goes
// to the person of the link that is open or to nobody, and one that is not good opens nothing: of another company, deleted
// by a recovery, of somebody taken out, or that has not looked at the person. Whoever cannot finds the password and the codes.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";

export const faces = tools => async function walk() {
  const { origin, login, copy, owner, inviteFrom, invitation, follow, withCodes, enroll, arrived, newPage, newTab, signIn, signOutToDoor, submit, session,
    nextCode, seedOf, database, cli, order, row, pictures } = tools;
  const step = label => { tools.step(label); console.log("·", label); };
  const table = "authentik_stages_authenticator_webauthn_webauthndevice";
  const saved = () => JSON.parse(database(`SELECT coalesce(json_object_agg(email, keys), '{}') FROM (SELECT u.email,
    json_agg(d.credential_id) AS keys FROM ${table} d JOIN authentik_core_user u ON u.id=d.user_id GROUP BY u.email) people`, "authentik"));
  const signedIn = email => Number(database(`SELECT count(*) FROM authentik_core_authenticatedsession s
    JOIN authentik_core_user u ON u.id=s.user_id WHERE u.email='${email}'`, "authentik"));

  // A phone with its keys. `looks: false` answers without having looked at anybody.
  async function device(page, { looks = true } = {}) {
    const chrome = await page.context().newCDPSession(page);
    await chrome.send("WebAuthn.enable", { enableUI: false });
    const { authenticatorId } = await chrome.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2",
      transport: "internal", hasResidentKey: true, hasUserVerification: looks, isUserVerified: looks, automaticPresenceSimulation: true } });
    return {
      keys: async () => (await chrome.send("WebAuthn.getCredentials", { authenticatorId })).credentials,
      add: credential => chrome.send("WebAuthn.addCredential", { authenticatorId, credential }),
      remove: () => chrome.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId }),
    };
  }
  // The window of the phone stays open until `answer`.
  const slow = page => page.addInitScript(() => {
    for (const name of ["create", "get"]) {
      const original = navigator.credentials[name].bind(navigator.credentials);
      navigator.credentials[name] = async options => {
        const key = await original(options);
        await new Promise(resolve => { window.answer = resolve; });
        return key;
      };
    }
  });
  const answer = async page => { await page.waitForFunction(() => window.answer); await page.evaluate(() => window.answer()); };
  // The browser obeys the page and refuses by itself a device that has not looked. An altered page asks for nothing, and for
  // the key it wants.
  const altered = (page, key) => page.addInitScript(id => {
    for (const name of ["create", "get"]) {
      const original = navigator.credentials[name].bind(navigator.credentials);
      navigator.credentials[name] = ({ publicKey, ...rest }) => {
        publicKey.userVerification = "discouraged";
        if (publicKey.authenticatorSelection) publicKey.authenticatorSelection.userVerification = "discouraged";
        if (name === "get" && id) publicKey.allowCredentials = [{ type: "public-key", id: Uint8Array.from(atob(id), c => c.charCodeAt(0)) }];
        return original({ publicKey, ...rest });
      };
    }
  }, key?.credentialId ?? "");
  const starts = copy.start.split("<br>")[0];
  const waiting = page => page.locator("ak-stage-authenticator-webauthn, ak-stage-authenticator-validate-webauthn").first();
  const other = page => page.locator('a[href*="next="]:visible');
  const ours = (node, side = "::before") => node.evaluate((element, side) => getComputedStyle(element, side).content, side);
  async function first(page, email) {
    await page.getByText(copy.account.replace("{email}", email)).waitFor();
    await page.getByText(starts).waitFor();
  }
  async function inside(page, expected) {
    await arrived(page);
    assert.equal((await session(page)).role, expected);
  }
  async function enrol(page, email, expected) {
    await follow(page, email);
    await first(page, email);
    await submit(page);
    await inside(page, expected);
    assert.equal(saved()[email].length, 1);
    assert.equal(signedIn(email), 1);
  }
  async function button(page, address = "/auth/oidc/login") {
    await page.goto(origin + address);
    const face = page.locator('a[data-ouia-component-id="passwordless"]:visible');
    assert.equal(await ours(face), JSON.stringify(copy.faceLogin));
    await face.click();
  }
  // It did not work: the page says so in Spanish, lets them try again and leads to the other way.
  async function failed(page, signingIn = false) {
    const notice = page.locator("ak-empty-state:not([loading])").first();
    await notice.waitFor();
    assert.equal(await ours(notice), JSON.stringify(copy.faceFailedTitle));
    const text = notice.locator(":scope > span");
    assert.equal(await ours(text), JSON.stringify(signingIn ? copy.faceFailedText : copy.deviceFailed));
    if (!signingIn) assert.equal(await ours(text, "::after"), JSON.stringify(copy.deviceOther));
    assert.equal(await ours(page.locator(".pf-c-form button:visible")), JSON.stringify(copy.faceRetry));
    assert.equal(await ours(other(page)), JSON.stringify(copy.faceOther));
  }
  async function refused(page) {
    await page.getByText(copy.faceRefused).waitFor();
    await page.locator('a.pf-c-button[href^="/flows/-/cancel/"]:visible').click();
    await page.waitForURL(url => url.origin === origin);
    assert.equal((await session(page)).status, 401);
  }
  // The other way, from the page of the password on.
  async function codes(page, expected) {
    const password = randomBytes(24).toString("base64url"), fields = page.locator('input[type="password"]:visible');
    await fields.nth(1).waitFor();
    await fields.first().fill(password);
    await fields.nth(1).fill(password);
    await submit(page);
    const code = page.locator('ak-stage-authenticator-totp input[name="code"]:visible').first();
    await code.waitFor();
    await tools.checkCodePage(page);
    const seed = await seedOf(page);
    await code.fill(await nextCode(seed));
    await submit(page);
    await inside(page, expected);
    return { password, seed };
  }
  const leaves = page => page.context().clearCookies();
  const note = async page => (await page.context().cookies(origin)).some(c => c.name === "__Host-nexo-face" && c.value === "1");
  const person = page => page.evaluate(async () => (await (await fetch("/auth/session")).json()).user.id);
  // Count the pages actually opened, including any chooser that flashed before the device prompt.
  function signInPages(page) {
    const seen = [];
    page.on("request", request => {
      if (!request.isNavigationRequest()) return;
      const url = new URL(request.url());
      if (url.origin === login && url.pathname.startsWith("/if/flow/")) seen.push(url.pathname.split("/")[3]);
    });
    return () => seen.splice(0);
  }

  step("the first owner enters with the face, administers, and the next day the face is enough");
  const admin = await newPage(), phone = await device(admin);
  await follow(admin, owner);
  await first(admin, owner);
  await admin.screenshot({ path: pictures + "/face-start.png" });
  await submit(admin);
  await inside(admin, "admin");
  const administers = page => page.evaluate(async () => (await fetch("/api/admin/invitations")).status);
  assert.equal(await administers(admin), 200);
  await leaves(admin);
  await button(admin);
  await inside(admin, "admin");
  assert.equal(await administers(admin), 200);
  step("signing in again, as the portal asks before what matters, takes the face too");
  const adminPages = signInPages(admin);
  await admin.goto(origin + "/auth/oidc/login?reauth=1");
  await inside(admin, "admin");
  assert.deepEqual(adminPages(), ["company-face"]);
  assert.deepEqual(Object.keys(saved()), [owner]);
  step("a slow server does not ask for ever: what the page tells it as it opens may end after the answer of the face");
  let notices = 0;
  const executor = url => url.pathname === "/api/v3/flows/executor/company-face/";
  await admin.route(executor, async route => {
    const data = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    if (data.selected_challenge && !data.webauthn) {
      notices++;
      await admin.waitForResponse(answer => executor(new URL(answer.url())) && answer.request().postDataJSON()?.webauthn);
    }
    await route.continue();
  });
  await leaves(admin);
  await button(admin);
  await inside(admin, "admin");
  assert.equal(notices, 1);
  await admin.unrouteAll({ behavior: "wait" });
  step("a page that another tab has replaced says so, and does not ask for ever");
  const tab = await newPage(), [key] = await phone.keys();
  const twin = await newTab(tab);
  for (const page of [tab, twin]) {
    await slow(page);
    await (await device(page)).add(key);
    await button(page);
    await page.waitForFunction(() => window.answer);
    const prompt = page.locator("ak-stage-authenticator-validate-webauthn ak-empty-state[loading]");
    assert.equal(await ours(prompt), JSON.stringify(copy.faceAskingTitle));
    assert.equal(await ours(prompt.locator(":scope > span")), JSON.stringify(copy.faceAskingText));
    assert.equal(await ours(other(page)), JSON.stringify(copy.faceOther));
  }
  await answer(tab);
  await tab.getByText(copy.faceAgain).waitFor();
  assert.equal((await session(await visit(tab))).status, 401);

  await admin.goto(origin + "/equipo/");
  const people = {};
  for (const [who, name, role] of [["sol", "Sol Taller", "member"], ["luz", "Luz Visita", "client"], ["mar", "Mar Taller", "admin"], ["ugo", "Ugo Taller", "member"]])
    people[who] = await inviteFrom(admin, name, who + "@workshop.test", role);
  const { sol, luz, mar, ugo } = Object.fromEntries(Object.entries(people).map(([who, { email }]) => [who, email]));

  step("two people one after the other in the same browser: each one keeps a key of their own");
  const shared = await newPage(), both = await device(shared);
  await enrol(shared, sol, "member");
  const [solKey] = saved()[sol];
  await follow(shared, luz);
  await first(shared, luz);
  assert.equal((await session(await visit(shared))).role, "member");
  await submit(shared);
  await inside(shared, "client");
  assert.equal(signedIn(sol), 0);
  assert.deepEqual(saved()[sol], [solKey]);
  assert.equal(saved()[luz].length, 1);
  assert.equal((await both.keys()).length, 2);
  async function visit(page) {
    const tab = await newTab(page);
    await tab.goto(origin + "/next/");
    return tab;
  }

  step("a window that asks for the face of one person, while another opens their link in the same browser, saves nothing");
  const one = await newPage();
  await slow(one);
  await device(one);
  await follow(one, mar);
  await first(one, mar);
  await submit(one);
  await one.waitForFunction(() => window.answer);
  await one.getByText(mar).first().waitFor();
  const two = await newTab(one);
  await two.goto(await invitation(ugo));
  await first(two, ugo);
  await answer(one);
  await one.getByText(/^Hay que empezar de nuevo/).waitFor();
  assert.ok(!saved()[mar] && !saved()[ugo]);
  step("and once that other person is in, the window of the first one is of no use");
  await submit(one);
  await waiting(one).or(one.getByText(copy.expired.split(".")[0])).first().waitFor();
  await device(two);
  await two.reload();
  await first(two, ugo);
  await submit(two);
  await inside(two, "member");
  await one.goto(await invitation(mar));
  await one.getByText(copy.expired.split(".")[0]).first().waitFor();
  assert.equal((await session(two)).role, "member");
  assert.deepEqual([saved()[mar], saved()[ugo].length], [undefined, 1]);

  step("a device that has not looked at the person leaves no key: the password and the codes follow");
  cli("recover", ugo);
  const blind = await newPage();
  await altered(blind);
  const blindPhone = await device(blind, { looks: false });
  await follow(blind, ugo);
  await first(blind, ugo);
  await submit(blind);
  const ugoIs = await codes(blind, "member");
  assert.ok(!saved()[ugo]);
  step("and it does not open the account of anybody at the sign-in either");
  const [ownKey] = await phone.keys();
  const careless = await newPage();
  await altered(careless, ownKey);
  await (await device(careless, { looks: false })).add(ownKey);
  await button(careless);
  await refused(careless);

  step("whoever has a password and codes goes on with them");
  await leaves(blind);
  await blind.goto(origin + "/auth/oidc/login");
  await signIn(blind, ugo, ugoIs.password, ugoIs.seed);

  for (const desktop of [true, false]) {
    step((desktop ? "computer" : "phone") + ": the last successful method chooses the first page, never the person");
    const page = await newPage({ desktop });
    const press = async target => desktop ? target.click() : target.tap();
    const fromDoor = async () => {
      const door = page.locator("[data-ok-login]");
      await press(door);
      // A tap can finish before navigation. The door and Inicio have the same address.
      await door.waitFor({ state: "detached" });
    };
    const enter = async () => {
      await signOutToDoor(page);
      await fromDoor();
    };
    const who = desktop ? "Leo" : "Paz";
    await admin.goto(origin + "/equipo/");
    const invited = await inviteFrom(admin, who + " Taller", who.toLowerCase() + "@workshop.test", "member");
    await device(page);
    await enrol(page, invited.email, "member");
    assert.ok(await note(page));
    const pages = signInPages(page);
    // Let the portal session expire while the provider still knows the person.
    await page.context().clearCookies({ name: "__Host-nexo" });
    await page.goto(origin + "/next/");
    await fromDoor();
    await inside(page, "member");
    assert.deepEqual(pages(), []);
    assert.equal(await person(page), invited.user_id);

    await enter();
    await inside(page, "member");
    assert.deepEqual(pages(), ["company-face"]);
    assert.equal(await person(page), invited.user_id);

    // Playwright's own evaluations can set userActivation. Require an actual press on this page.
    const needsPress = await page.addInitScript(() => {
      const get = navigator.credentials.get.bind(navigator.credentials);
      let pressed = false;
      addEventListener("click", event => { pressed = event.isTrusted; }, { capture: true });
      navigator.credentials.get = options => pressed ? get(options)
        : Promise.reject(new DOMException("A press is needed", "NotAllowedError"));
    });
    await enter();
    await failed(page, true);
    await press(page.locator(".pf-c-form button:visible"));
    await inside(page, "member");
    assert.deepEqual(pages(), ["company-face"]);
    await needsPress.dispose();

    // Cancel an open prompt, then let the next person enter with a password without looping.
    const prompt = await page.addInitScript(() => {
      navigator.credentials.get = () => new Promise((_, reject) => {
        window.dismiss = () => reject(new DOMException("Cancelled", "NotAllowedError"));
      });
    });
    await enter();
    await page.waitForFunction(() => window.dismiss);
    await page.evaluate(() => window.dismiss());
    await failed(page, true);
    assert.ok(await note(page));
    assert.equal((await session(await visit(page))).status, 401);
    await prompt.dispose();
    await press(other(page));
    await signIn(page, ugo, ugoIs.password, ugoIs.seed);
    assert.deepEqual(pages(), ["company-face", "company-login"]);
    assert.equal(await person(page), people.ugo.user_id);
    assert.equal(await note(page), false);

    await enter();
    await press(page.locator('a[data-ouia-component-id="passwordless"]:visible'));
    await inside(page, "member");
    assert.deepEqual(pages(), ["company-login", "company-face"]);
    assert.equal(await person(page), invited.user_id);
    assert.ok(await note(page));

    // The same browser can be left without a device API.
    await signOutToDoor(page);
    const unsupported = await newTab(page);
    await unsupported.addInitScript(() => { delete Navigator.prototype.credentials; });
    await unsupported.goto(origin + "/auth/oidc/login");
    await failed(unsupported, true);
    await press(other(unsupported));
    await unsupported.locator('input[autocomplete="current-password"]:visible').waitFor();
    await page.context().close();

    step((desktop ? "computer" : "phone") + ": cancelling during enrolment still lets the person choose a password and codes");
    cli("recover", invited.email);
    const recovery = await newPage({ desktop });
    await recovery.emulateMedia({ colorScheme: "dark" });
    await recovery.addInitScript(() => {
      navigator.credentials.create = () => new Promise((_, reject) => {
        window.dismiss = () => reject(new DOMException("Cancelled", "NotAllowedError"));
      });
    });
    await follow(recovery, invited.email);
    await first(recovery, invited.email);
    await submit(recovery);
    await recovery.waitForFunction(() => window.dismiss);
    const notice = recovery.locator("ak-stage-authenticator-webauthn ak-empty-state[loading]");
    assert.equal(await ours(notice), JSON.stringify(copy.faceAskingTitle));
    const text = notice.locator(":scope > span");
    assert.equal(await ours(text), JSON.stringify(copy.deviceAsking));
    assert.equal(await ours(text, "::after"), JSON.stringify(copy.deviceLocal));
    assert.equal(await ours(other(recovery)), JSON.stringify(copy.faceOther));
    await recovery.evaluate(() => window.dismiss());
    await failed(recovery);
    await press(other(recovery));
    await tools.checkPasswordPage(recovery);
    await codes(recovery, "member");
    assert.equal(await person(recovery), invited.user_id);
    await recovery.context().close();
  }

  step("a key of another company with the same address opens nothing");
  const stranger = await newPage();
  await (await device(stranger)).add({ credentialId: randomBytes(16).toString("base64"), isResidentCredential: true,
    rpId: new URL(login).hostname, userHandle: randomBytes(32).toString("base64"), signCount: 1,
    privateKey: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "der" }).toString("base64") });
  await button(stranger);
  await refused(stranger);

  step("nobody signs in again as somebody else with a key of their own");
  await blindPhone.remove();
  await altered(blind, ownKey);
  await (await device(blind)).add(ownKey);
  await button(blind, "/auth/oidc/login?reauth=1");
  await blind.getByText(copy.faceRefused).waitFor();
  assert.equal((await session(await visit(blind))).role, "member");

  step("asking for a face does not give more attempts to type a password");
  const counters = (sql, ...rest) => database(sql.replace("TABLE", "authentik_policies_reputation_reputation"), "authentik", ...rest);
  counters("UPDATE TABLE SET score=10, expires=now()+interval '5 minutes' WHERE identifier=' company-login'");
  assert.ok(Number(counters("SELECT count(*) FROM TABLE WHERE identifier=' company-login'")) > 0);
  const guess = await newPage();
  for (let times = 0; times < 3; times++) {
    await button(guess);
    await waiting(guess).waitFor();
  }
  assert.equal(counters("SELECT max(score) FROM TABLE WHERE identifier=' company-login'"), "10");
  await guess.goto(origin + "/auth/oidc/login");
  await guess.locator('input[name="uidField"]:visible').fill(ugo);
  await guess.locator('input[type="password"]:visible').fill(randomBytes(12).toString("hex"));
  await submit(guess);
  await guess.getByText(copy.pause).waitFor();
  counters("UPDATE TABLE SET score=0 WHERE identifier=' company-login'");

  step("a browser that cannot, as the one inside some mail applications, leads to the password and the codes");
  const stored = database(`SELECT row_to_json(d) FROM ${table} d JOIN authentik_core_user u ON u.id=d.user_id WHERE u.email='${luz}'`, "authentik");
  cli("recover", luz);
  assert.equal((await session(shared)).status, 401);
  assert.ok(!saved()[luz]);
  // As if it had been on its way during the recovery. The link still opens after it has tried.
  database(`INSERT INTO ${table} SELECT * FROM json_populate_record(null::${table}, '${stored.replaceAll("'", "''")}')`, "authentik");
  const tardy = await newPage();
  await (await device(tardy)).add((await both.keys()).find(key => key.credentialId === Buffer.from(saved()[luz][0], "base64url").toString("base64")));
  await button(tardy);
  await refused(tardy);
  const old = await newPage();
  await old.addInitScript(() => { delete Navigator.prototype.credentials; });
  await follow(old, luz);
  await first(old, luz);
  await submit(old);
  await failed(old);
  await old.getByText(luz).first().waitFor();
  await old.screenshot({ path: pictures + "/face-other-way.png" });
  await other(old).click();
  await codes(old, "client");
  assert.ok(!saved()[luz]);
  await leaves(old);
  await button(old);
  await failed(old, true);
  await other(old).click();
  await old.locator('input[name="uidField"]:visible').waitFor();
  assert.ok(new URL(old.url()).searchParams.get("next").startsWith("/application/o/authorize/"));
  step("a recovery deletes the key: the one before opens nothing");
  await leaves(shared);
  const before = await both.keys();
  const luzOnly = await newPage(), luzPhone = await device(luzOnly);
  const luzKey = before.find(key => key.credentialId !== Buffer.from(solKey, "base64url").toString("base64"));
  await luzPhone.add(luzKey);
  await button(luzOnly);
  await refused(luzOnly);

  step("whoever is taken out does not come in with their key");
  const gone = await newPage();
  await (await device(gone)).add(before.find(key => key !== luzKey));
  await button(gone);
  await inside(gone, "member");
  assert.equal(await order(admin, { orden: "desactivar", user_id: people.sol.user_id }), 200);
  assert.equal((await session(gone)).status, 401);
  await leaves(gone);
  await button(gone);
  await gone.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
  assert.equal((await session(gone)).status, 401);
  assert.equal(signedIn(sol), 0);

  step("an answer that is lost when the key is saved costs a reload, and the link is spent for any other browser");
  cli("recover", ugo);
  const cut = await newPage();
  await slow(cut);
  await device(cut);
  await follow(cut, ugo);
  await first(cut, ugo);
  await submit(cut);
  await cut.waitForFunction(() => window.answer);
  const late = await newPage();
  await late.goto(await invitation(ugo));
  await late.getByText(copy.expired.split(".")[0]).first().waitFor();
  await cut.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (address, options) => {
      window.fetch = original;
      await original(address, { ...options, redirect: "manual" });
      return new Response("", { status: 503 });
    };
  });
  await answer(cut);
  await cut.locator("ak-stage-flow-error").waitFor({ state: "attached" });
  assert.equal(saved()[ugo].length, 1);
  await cut.reload();
  await inside(cut, "member");
  assert.equal(saved()[ugo].length, 1);

  step("an administrator who started with codes administers, and one who recovers with the face too");
  cli("recover", mar);
  await enroll(mar);
  cli("recover", mar);
  const again = await newPage();
  await device(again);
  await enrol(again, mar, "admin");
  assert.equal(await administers(again), 200);
};
