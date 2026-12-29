// One browser and several people. Wherever somebody stops, and whichever tab they go back to, what they type goes to the
// account in front of them or to none, the portal never opens as somebody else, and what they leave halfway is of no use
// to whoever sits down next.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const AGAIN = /^Hay que empezar de nuevo/;

export async function sharedBrowser(tools) {
  const { admin, origin, login, copy, owner, invite, invitation, follow, newPage, newTab, signIn, ownerSignsIn, signOut, session, nextCode,
    seedOf, database, cli } = tools;
  const step = label => { tools.step(label); console.log("·", label); };
  const passwords = page => page.locator('input[type="password"]:visible');
  const press = page => page.locator('button[type="submit"]:visible').last().click();
  const otp = page => page.locator('ak-stage-authenticator-totp input[name="code"]:visible, ak-stage-authenticator-totp input[autocomplete="one-time-code"]:visible').first();
  const secret = () => randomBytes(24).toString("base64url");

  // Compare fingerprints in memory. Never print a password hash or a device key.
  const factors = () => JSON.parse(database(`SELECT json_object_agg(u.email, json_build_object(
      'password', sha256(u.password::bytea),
      'devices', (SELECT json_agg(sha256(d.key::bytea) ORDER BY d.id)
        FROM authentik_stages_authenticator_totp_totpdevice d WHERE d.user_id=u.id AND d.confirmed)))
    FROM authentik_core_user u WHERE u.email <> ''`, "authentik"));
  const portals = () => Number(database("SELECT count(*) FROM sessions"));
  const signedIn = () => database(`SELECT coalesce(string_agg(u.email, ',' ORDER BY u.email), '')
    FROM authentik_core_authenticatedsession s JOIN authentik_core_user u ON u.id=s.user_id`, "authentik");
  const subject = email => database(`SELECT uuid FROM authentik_core_user WHERE email='${email}'`, "authentik");
  // Only these people may have different credentials since the last look.
  let known = factors();
  function changed(...people) {
    const now = factors();
    for (const email of Object.keys({ ...known, ...now })) {
      const same = isDeepStrictEqual(now[email], known[email]);
      assert.equal(same, !people.includes(email), `Unexpected credentials for ${email}`);
      if (people.includes(email)) assert.equal(now[email].devices.length, 1);
    }
    const keys = Object.values(now).flatMap(person => person.devices ?? []);
    assert.equal(new Set(keys).size, keys.length, "Two accounts share a device");
    known = now;
  }

  const starts = copy.start.split("<br>")[0];
  // What each page of the enrolment has to say, and whose account it names.
  async function first(page, email, again = false) {
    // The page before may be this same one, without the notice.
    if (again) await page.getByText(AGAIN).waitFor();
    await page.getByText("Cuenta: " + email).waitFor();
    // The first page offers the face. What this walk leaves halfway are passwords and codes: face.mjs does the other.
    const codes = page.getByText(copy.startCodes);
    await page.getByText(starts).or(codes).first().waitFor();
    if (!await codes.count()) {
      await page.locator('a[href*="way=codes"]').click();
      await codes.waitFor();
    }
    if (!again) assert.equal(await page.getByText(AGAIN).count(), 0);
    assert.equal(await passwords(page).count(), 0);
  }
  async function choose(page, email) {
    await passwords(page).first().waitFor();
    await page.getByText("Cuenta: " + email).waitFor();
    assert.equal(await passwords(page).count(), 2);
  }
  // The page of the code, loaded again, asks for the password first. It does not show the one of before, and a code is not enough.
  async function chooseAgain(page, email) {
    await choose(page, email);
    await page.getByText(copy.passwordAgain).waitFor();
    assert.deepEqual([await otp(page).count(), await passwords(page).first().inputValue()], [0, ""]);
  }
  // The last code arrives, or not, and the browser is left without the answer.
  async function loseCode(page, code, reply) {
    await page.route("**/api/v3/flows/executor/**", reply, { times: 1 });
    await otp(page).fill(code);
    await press(page);
    const lost = page.locator("ak-stage-flow-error ak-empty-state > span");
    await lost.waitFor({ state: "attached" });
    assert.equal(await ours(lost), JSON.stringify(copy.reload));
  }
  const taken = async route => { await route.fetch({ maxRedirects: 0, timeout: 60000 }); await route.fulfill({ status: 503 }); };
  async function type(page, value) {
    await passwords(page).first().fill(value);
    await passwords(page).nth(1).fill(value);
    await press(page);
  }
  // What the theme puts in the place of Authentik's English, or beside it.
  const ours = node => node.evaluate(element => getComputedStyle(element, "::before").content);
  async function scan(page, email) {
    await otp(page).waitFor();
    await page.getByText(email, { exact: true }).first().waitFor();
    assert.equal(await ours(page.locator(".qr-container")), JSON.stringify(copy.pasteKey));
    assert.equal(await page.locator("qr-code:visible, ak-stage-authenticator-totp form > p:visible").count(), 0);
  }
  // On the phone that has the authenticator app there is nothing to scan. The button gives the key.
  async function copied(page) {
    await page.evaluate(() => { navigator.clipboard.write = async ([item]) => { window.copied = await (await item.getType("text/plain")).text(); }; });
    const button = page.locator(".qr-buttons button:visible");
    assert.equal(await button.count(), 1);
    assert.equal(await ours(button), JSON.stringify(copy.copyKey));
    await button.click();
    await page.waitForFunction(() => window.copied);
    const notice = page.locator("ak-message .pf-c-alert");
    await notice.waitFor();
    assert.equal(await ours(notice.locator("#message-title")), JSON.stringify(copy.copied));
    assert.equal((await notice.innerText()).trim(), "");
    const { x, width } = await notice.boundingBox();
    assert.ok(x >= 0 && x + width <= page.viewportSize().width, "The phone cuts the notice");
    return page.evaluate(() => window.copied);
  }
  async function confirm(page) {
    await otp(page).fill(await nextCode(await seedOf(page)));
    await press(page);
  }
  // The last code leaves the person in the portal, as themselves, without signing in again.
  async function enter(page, email, expected) {
    await confirm(page);
    await page.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
    await page.waitForLoadState();
    const { user } = await page.evaluate(async () => (await fetch("/auth/session")).json());
    assert.equal(user.id, database(`SELECT user_id FROM oiksys_identities WHERE subject='${subject(email)}'`));
    assert.equal(user.role, expected);
    assert.ok(signedIn().split(",").includes(email));
    changed(email);
    return seedOf(page);
  }
  // The link was spent and this browser has nothing halfway for it: the page says so, and whose account is open.
  async function dead(page, inside = "") {
    await page.getByText(copy.expired + (inside && " " + copy.whoseSession.replace("{email}", inside)), { exact: true }).waitFor();
    assert.deepEqual([await passwords(page).count(), await otp(page).count()], [0, 0]);
  }
  // The arrow of the browser, until the page of an invitation.
  async function goBack(page) {
    for (let pages = 0; !new URL(page.url()).searchParams.has("invitation_token"); pages++) {
      assert.ok(pages < 8, "There is no invitation behind");
      await page.goBack({ waitUntil: "commit" });
    }
  }
  // Lose one of the answers between «Continuar» and the password, with the cookies it brought. The ones before it arrive.
  async function loseAnswer(page, number) {
    const context = page.context();
    // This script asks in the place of the browser. Give it as long as the page has: a slow machine is not a lost answer.
    const patience = { maxRedirects: 0, timeout: 60000 };
    let answers = 0, lost, broken;
    const done = new Promise((resolve, reject) => { lost = resolve; broken = reject; });
    done.catch(() => {});
    const watched = url => url.pathname.startsWith("/api/v3/flows/executor/") || url.pathname === "/auth/oidc/leave";
    const lose = async route => {
      const portal = route.request().url().startsWith(origin);
      if (portal && ++answers < number) return route.continue();
      let cookies = await context.cookies(), reply = await route.fetch(patience);
      // The browser follows these by itself, and each one can bring cookies.
      while (!portal && ++answers < number && reply.status() === 302) {
        cookies = await context.cookies();
        reply = await context.request.get(new URL(reply.headers().location, login).href, patience);
      }
      if (answers < number) return route.fulfill({ response: reply });
      await context.clearCookies();
      await context.addCookies(cookies);
      await route.fulfill({ status: 503 });
      await page.unroute(watched);
      lost();
    };
    await page.route(watched, route => lose(route).catch(broken));
    await press(page);
    await done;
  }
  // What the page tells them to ask for: the owner sends it again from Administración, on another computer.
  async function resend(name) {
    const office = await newPage();
    await office.goto(origin + "/auth/oidc/login");
    await ownerSignsIn(office);
    await office.goto(origin + "/equipo/");
    const row = office.locator(".adm-row").filter({ hasText: name });
    await row.getByText("Invitación enviada").waitFor();
    await row.getByRole("link").click();
    await office.locator(".ok-panel").getByRole("button", { name: "Más acciones" }).click();
    // On a phone the menu is a sheet of buttons.
    await office.getByRole("dialog").getByRole("button", { name: "Reenviar invitación" }).click();
    const sent = office.waitForResponse(r => r.url().endsWith("/resend") && r.request().method() === "POST");
    await office.getByRole("dialog").getByRole("button", { name: "Reenviar", exact: true }).click();
    assert.equal((await sent).status(), 202);
    await office.goto(origin + "/next/");
    await signOut(office);
    await office.context().close();
  }
  const username = page => page.locator('input[name="uidField"]:visible, input[name="uid_field"]:visible').first();
  const form = page => username(page).waitFor();
  async function visit(page) {
    const tab = await newTab(page);
    await tab.goto(origin);
    return tab;
  }
  // Authentik names this button in English. The theme puts ours.
  async function leave(page) {
    const button = page.locator('a.pf-c-button[href^="/flows/-/cancel/"]:visible');
    assert.equal(await ours(button), JSON.stringify(copy.backToPortal));
    await button.click();
    await page.waitForURL(url => url.origin === origin);
  }
  // Whoever opens the portal finds the way in, and going in asks for credentials.
  async function closed(page, enter = false) {
    const tab = await visit(page);
    await tab.locator("[data-ok-login]:visible").waitFor();
    assert.equal((await session(tab)).status, 401);
    assert.equal(portals(), 0);
    assert.equal(signedIn(), "");
    if (enter) {
      await tab.locator("[data-ok-login]:visible").click();
      await form(tab);
    }
    await tab.close();
  }

  const sol = (await invite("Sol Taller", "sol@workshop.test", "member")).email;
  const luz = (await invite("Luz Visita", "luz@workshop.test", "client")).email;
  const mar = (await invite("Mar Taller", "mar@workshop.test", "admin")).email;
  const ugo = (await invite("Ugo Taller", "ugo@workshop.test", "admin")).email;
  const earlier = (await invite("Nube Taller", "nube@workshop.test", "member")).email;
  known = factors();
  const spent = await invitation(owner);

  for (const [label, url, message] of [
    ["a new invitation", await invitation(sol), starts],
    ["a used invitation", spent, copy.expired],
    ["the sign-in page", login + "/if/flow/company-login/", copy.whoseSession.replace("{email}", owner)],
  ]) {
    step(`looking at ${label} changes nothing for the owner`);
    await admin.goto(url);
    await admin.getByText(message).first().waitFor();
    if (label !== "a new invitation") {
      await admin.getByText(copy.whoseSession.replace("{email}", owner)).first().waitFor();
      await leave(admin);
    } else await admin.goto(origin);
    assert.equal((await session(admin)).owner, true);
    assert.deepEqual([portals(), signedIn()], [1, owner]);
    changed();
  }

  step("going on with an invitation closes the portal of the owner, and stopping there leads to the way in");
  const tab = await newTab(admin);
  await follow(tab, sol);
  await first(tab, sol);
  assert.equal((await session(admin)).owner, true);
  await press(tab);
  await choose(tab, sol);
  assert.equal((await session(admin)).status, 401);
  await closed(tab, true);
  step("the sign-in page of another tab does not take the password, and the enrolment starts again");
  await type(tab, secret());
  await first(tab, sol, true);
  changed();
  await press(tab);
  await choose(tab, sol);
  const password = { [sol]: secret(), [luz]: secret(), [mar]: secret() };
  await type(tab, password[sol]);
  await scan(tab, sol);
  step("stopping at the code leads to the way in, and the mail goes on in this browser and in no other");
  await closed(tab);
  const elsewhere = await newPage();
  await follow(elsewhere, sol);
  await dead(elsewhere);
  await elsewhere.context().close();
  changed();
  await tab.close();
  const back = await newTab(admin);
  await follow(back, sol);
  await chooseAgain(back, sol);
  await type(back, password[sol]);
  await scan(back, sol);
  const seeds = { [sol]: await enter(back, sol, "member") };
  step("the mail opened again after finishing says what to do, and they can sign out and in");
  await follow(back, sol);
  await dead(back, sol);
  await leave(back);
  await signOut(back);
  await back.close();
  await closed(admin);
  await admin.goto(origin);
  await admin.locator("[data-ok-login]:visible").click();
  await signIn(admin, sol, password[sol], seeds[sol]);
  assert.deepEqual(await session(admin), { status: 200, owner: false, role: "member", guest: false });

  step("somebody at the code of the sign-in when an administrator's invitation goes on in another tab");
  const member = await newPage();
  await member.goto(origin + "/auth/oidc/login");
  await username(member).fill(sol);
  await passwords(member).first().fill(password[sol]);
  await press(member);
  const code = member.locator("#validation-code-input");
  await code.waitFor();
  const other = await newTab(member);
  await follow(other, ugo);
  await first(other, ugo);
  await press(other);
  await choose(other, ugo);
  await code.fill(await nextCode(seeds[sol]));
  await press(member);
  await member.getByText(copy.signInAgain).waitFor();
  assert.equal((await session(await visit(member))).status, 401);
  await leave(member);
  await member.locator("[data-ok-login]:visible").click();
  await signIn(member, sol, password[sol], seeds[sol]);
  assert.equal((await session(member)).role, "member");
  step("what an administrator left at the password is of no use to whoever signs in after them, nor once they sign out");
  await type(other, secret());
  await dead(other, sol);
  await follow(other, ugo);
  await dead(other, sol);
  assert.equal((await session(member)).role, "member");
  await signOut(member);
  await follow(other, ugo);
  await dead(other);
  changed();
  await member.context().close();

  step("two invitations at once: an administrator stops at the code and another person goes on with theirs");
  const one = await newTab(admin), two = await newTab(admin);
  await follow(one, mar);
  await first(one, mar);
  await follow(two, luz);
  await first(two, luz);
  await press(one);
  await first(one, mar, true);
  await press(one);
  await choose(one, mar);
  assert.equal((await session(admin)).status, 401);
  await type(one, password[mar]);
  await scan(one, mar);
  await press(two);
  await first(two, luz, true);
  await press(two);
  await choose(two, luz);
  step("the code typed in the first tab reaches nobody, and the second person finishes");
  await confirm(one);
  await dead(one);
  changed();
  await type(two, password[luz]);
  await first(two, luz, true);
  await press(two);
  await choose(two, luz);
  await type(two, password[luz]);
  await scan(two, luz);
  seeds[luz] = await enter(two, luz, "client");
  assert.deepEqual(await session(two), { status: 200, owner: false, role: "client", guest: true });
  step("what the administrator left at the code is of no use to the person who came after");
  await follow(one, mar);
  await dead(one, luz);
  assert.equal((await session(two)).guest, true);
  changed();
  step("the administrator finishes with another link");
  await resend("Mar Taller");
  known = factors();
  await follow(one, mar);
  await first(one, mar);
  assert.equal((await session(two)).guest, true, "Until they go on, the session of the other person stays");
  await press(one);
  await choose(one, mar);
  assert.equal((await session(two)).status, 401);
  await type(one, password[mar]);
  await scan(one, mar);
  seeds[mar] = await enter(one, mar, "admin");
  assert.deepEqual(await session(one), { status: 200, owner: false, role: "admin", guest: false });
  assert.equal(await one.evaluate(async () => (await fetch("/api/admin/invitations")).status), 200, "The second factor counts");
  const clean = await newPage();
  await clean.goto(origin + "/auth/oidc/login");
  await signIn(clean, luz, password[luz], seeds[luz]);
  assert.equal((await session(clean)).guest, true);
  await clean.context().close();

  step("a recovery in the browser of somebody else closes their portal too");
  cli("recover", luz);
  known = factors();
  const recovery = await newTab(one);
  await follow(recovery, luz);
  await first(recovery, luz);
  assert.equal((await session(one)).role, "admin");
  await press(recovery);
  await choose(recovery, luz);
  await closed(recovery, true);
  await type(recovery, password[luz]);
  await first(recovery, luz, true);
  await press(recovery);
  await choose(recovery, luz);
  await type(recovery, password[luz]);
  await scan(recovery, luz);
  await enter(recovery, luz, "client");

  step("«¿No eres tú?» ends a recovery that was halfway, and the way back is of no use to whoever signs in next");
  cli("recover", luz);
  known = factors();
  await follow(recovery, luz);
  await first(recovery, luz);
  await press(recovery);
  await choose(recovery, luz);
  await type(recovery, secret());
  await scan(recovery, luz);
  await recovery.getByText("¿No eres tú?").click();
  await recovery.waitForURL(url => url.origin === origin);
  await recovery.locator("[data-ok-login]:visible").waitFor();
  const next = await newTab(recovery);
  await next.goto(origin + "/auth/oidc/login");
  await signIn(next, sol, password[sol], seeds[sol]);
  await goBack(recovery);
  await dead(recovery, sol);
  await follow(recovery, luz);
  await dead(recovery, sol);
  assert.equal((await session(next)).role, "member");
  await next.close();
  changed();
  step("an enrolment left halfway ends by itself");
  cli("recover", luz);
  known = factors();
  const grant = `authentik_core_token WHERE identifier='invite-${subject(luz)}'`;
  await follow(recovery, luz);
  await first(recovery, luz);
  await press(recovery);
  await choose(recovery, luz);
  assert.equal(database(`SELECT expires BETWEEN now() + interval '14 minutes' AND now() + interval '15 minutes' FROM ${grant}`, "authentik"), "t");
  database(`UPDATE ${grant.replace(" WHERE", " SET expires=now() WHERE")}`, "authentik");
  await type(recovery, secret());
  await dead(recovery);
  await follow(recovery, luz);
  await dead(recovery);
  changed();
  cli("recover", luz);
  known = factors();
  await follow(recovery, luz);
  await first(recovery, luz);
  await press(recovery);
  await choose(recovery, luz);
  await type(recovery, password[luz]);
  await scan(recovery, luz);
  await enter(recovery, luz, "client");

  step("somebody loses the last answer and leaves");
  cli("recover", mar);
  const left = await newPage();
  await follow(left, mar);
  await first(left, mar);
  await press(left);
  await choose(left, mar);
  await type(left, password[mar]);
  await scan(left, mar);
  await loseCode(left, await nextCode(await seedOf(left)), taken);
  const since = Date.now();

  step("the person goes on after losing any of the answers to «Continuar»");
  for (const number of [1, 2, 3, 4, 5, 6]) {
    cli("recover", luz);
    known = factors();
    const phone = await newPage();
    await follow(phone, luz);
    await first(phone, luz);
    await loseAnswer(phone, number);
    await phone.reload();
    // The second one brings the new session. Without it the link is still good, and they start again.
    if (number === 2) {
      await first(phone, luz);
      await press(phone);
    }
    await choose(phone, luz);
    const another = await newPage();
    await follow(another, luz);
    await dead(another);
    await another.context().close();
    await type(phone, password[luz]);
    await scan(phone, luz);
    if (number === 6) {
      seeds[luz] = await enter(phone, luz, "client");
      await phone.locator("[data-ok-guest-logout]:visible").click();
      await phone.locator("[data-ok-login]:visible").waitFor();
    }
    await phone.context().close();
  }

  step("and whoever loads that page more than a minute later starts again, and is not in");
  await left.waitForTimeout(Math.max(0, 61000 - (Date.now() - since)));
  known = factors();
  await left.reload();
  await first(left, mar, true);
  await press(left);
  await choose(left, mar);
  await type(left, password[mar]);
  await scan(left, mar);
  seeds[mar] = await enter(left, mar, "admin");
  await signOut(left);
  await left.context().close();
  await recovery.goto(origin + "/auth/oidc/login");
  await signIn(recovery, luz, password[luz], seeds[luz]);

  step("somebody without access any more leaves the browser free for the others");
  database(`DELETE FROM oiksys_identities WHERE subject='${subject(luz)}'`);
  await recovery.goto(login + "/if/flow/company-login/");
  await recovery.getByText(copy.whoseSession.replace("{email}", luz)).first().waitFor();
  await leave(recovery);
  await recovery.locator("[data-ok-login]:visible").click();
  await recovery.waitForURL(url => url.origin === origin && url.searchParams.get("aviso") === "sin-vinculo");
  await recovery.locator("[data-ok-login]:visible").click();
  await form(recovery);
  assert.deepEqual([portals(), signedIn()], [0, ""]);
  await signIn(recovery, mar, password[mar], seeds[mar]);
  assert.equal((await session(recovery)).role, "admin");

  step("a link sent before the enrolment had a single page still opens it, with somebody signed in too");
  const key = new URL(await invitation(earlier)).searchParams.get("invitation_token");
  await recovery.goto(login + "/if/flow/company-start/?" + new URLSearchParams({ next: "/if/flow/company-activate/?flow_token=" + key }));
  await first(recovery, earlier);
  const late = await newPage();
  await follow(late, earlier);
  await first(late, earlier);
  await press(recovery);
  await choose(recovery, earlier);

  step("an answer that is lost costs a reload, and another browser with the same link cannot undo what was saved");
  password[earlier] = secret();
  await type(recovery, password[earlier]);
  await scan(recovery, earlier);
  const phone = await copied(recovery);
  assert.ok(phone === await seedOf(recovery), "The button copied something else");
  // First the request does not arrive. Then it does, and what is lost is the answer.
  await loseCode(recovery, await nextCode(phone), route => route.fulfill({ status: 503 }));
  await recovery.reload();
  await chooseAgain(recovery, earlier);
  await type(recovery, password[earlier]);
  await scan(recovery, earlier);
  assert.ok(phone === await seedOf(recovery), "The page gave another key");
  await loseCode(recovery, await nextCode(phone), taken);
  await press(late);
  await dead(late);
  await late.context().close();
  await recovery.reload();
  await recovery.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/"));
  assert.equal((await session(recovery)).role, "member");
  changed(earlier);

  step("a sign-in that another tab replaced says what to do and opens nobody else's portal");
  await signOut(recovery);
  const last = await newTab(recovery);
  await last.goto(origin + "/auth/oidc/login");
  await form(last);
  await username(recovery).fill(earlier);
  await passwords(recovery).first().fill(password[earlier]);
  await press(recovery);
  await recovery.locator("#validation-code-input").waitFor();
  assert.equal(await ours(recovery.locator("#validation-code-help")), JSON.stringify(copy.codeOnce));
  await recovery.locator("#validation-code-input").fill(await nextCode(phone));
  await press(recovery);
  await recovery.waitForURL(url => url.origin === origin && url.searchParams.get("aviso") === "entrada-sin-acabar");
  await recovery.locator('[data-ok-notice="entrada-sin-acabar"]').waitFor();
  assert.equal((await session(recovery)).status, 401);
  await username(last).fill(sol);
  await passwords(last).first().fill(password[sol]);
  await press(last);
  await last.getByText(copy.whoseSession.replace("{email}", earlier)).first().waitFor();
  await recovery.locator("[data-ok-login]:visible").click();
  await recovery.waitForURL(url => url.origin === origin && !url.pathname.startsWith("/auth/") && !url.search);
  assert.equal((await session(recovery)).role, "member");
  const { user } = await recovery.evaluate(async () => (await fetch("/auth/session")).json());
  assert.equal(user.id, database(`SELECT user_id FROM oiksys_identities WHERE subject='${subject(earlier)}'`));
}
