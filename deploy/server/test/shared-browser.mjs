// One browser and several people. Wherever somebody stops, and whichever tab they go back to, what they type goes to the
// account in front of them, and the portal never opens as somebody else.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const AGAIN = /^Hay que empezar de nuevo/;

export async function sharedBrowser(tools) {
  const { admin, origin, login, copy, owner, invite, invitation, follow, newPage, newTab, signIn, signOut, session, nextCode,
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

  // What each page of the enrolment has to say, and whose account it names.
  async function first(page, email, again = false) {
    // The page before may be this same one, without the notice.
    if (again) await page.getByText(AGAIN).waitFor();
    await page.getByText("Cuenta: " + email).waitFor();
    await page.getByText(copy.start).waitFor();
    if (!again) assert.equal(await page.getByText(AGAIN).count(), 0);
    assert.equal(await passwords(page).count(), 0);
  }
  async function choose(page, email) {
    await passwords(page).first().waitFor();
    await page.getByText("Cuenta: " + email).waitFor();
    assert.equal(await passwords(page).count(), 2);
  }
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
    assert.equal(await ours(page.locator(".qr-container")), JSON.stringify(copy.samePhone));
  }
  // On the phone that has the authenticator app there is nothing to scan. The button gives the key.
  async function copied(page) {
    await page.evaluate(() => { navigator.clipboard.write = async ([item]) => { window.copied = await (await item.getType("text/plain")).text(); }; });
    const button = page.locator(".qr-buttons button:visible").last();
    assert.equal(await ours(button), JSON.stringify(copy.copyKey));
    await button.click();
    await page.waitForFunction(() => window.copied);
    return page.evaluate(() => window.copied);
  }
  async function confirm(page) {
    await otp(page).fill(await nextCode(await seedOf(page)));
    await press(page);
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
    const button = page.locator('a.pf-c-button[href="/flows/-/cancel/"]:visible');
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
  const earlier = (await invite("Nube Taller", "nube@workshop.test", "member")).email;
  known = factors();
  const spent = await invitation(owner);

  for (const [label, url, message] of [
    ["a new invitation", await invitation(sol), copy.start],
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
  step("stopping at the code leads to the way in, and the mail still opens the enrolment");
  await closed(tab);
  changed();
  await tab.close();
  const back = await newTab(admin);
  await follow(back, sol);
  await scan(back, sol);
  await confirm(back);
  await form(back);
  changed(sol);
  const seeds = { [sol]: await seedOf(back) };
  step("stopping before signing in leads to the way in, and the mail says what to do");
  await back.close();
  await closed(admin);
  await follow(admin, sol);
  await admin.getByText(copy.expired, { exact: true }).waitFor();
  await leave(admin);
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
  await follow(other, mar);
  await first(other, mar);
  await press(other);
  await choose(other, mar);
  await code.fill(await nextCode(seeds[sol]));
  await press(member);
  await member.getByText(copy.signInAgain).waitFor();
  assert.equal((await session(await visit(member))).status, 401);
  await leave(member);
  await member.locator("[data-ok-login]:visible").click();
  await signIn(member, sol, password[sol], seeds[sol]);
  assert.equal((await session(member)).role, "member");
  await type(other, secret());
  await first(other, mar, true);
  assert.equal((await session(member)).role, "member");
  changed();
  await signOut(member);
  await member.context().close();

  step("two invitations at once: the password typed in the first tab reaches nobody else");
  const one = await newTab(admin), two = await newTab(admin);
  await follow(one, luz);
  await first(one, luz);
  await follow(two, mar);
  await first(two, mar);
  await press(one);
  await first(one, luz, true);
  await press(one);
  await choose(one, luz);
  await press(two);
  await first(two, mar, true);
  await press(two);
  await choose(two, mar);
  assert.equal((await session(admin)).status, 401);
  await type(one, password[luz]);
  await first(one, luz, true);
  changed();
  step("two invitations at once: the code typed after the other tab went on reaches nobody else");
  await press(one);
  await choose(one, luz);
  await type(one, password[luz]);
  await scan(one, luz);
  await type(two, password[mar]);
  await first(two, mar, true);
  await press(two);
  await choose(two, mar);
  await confirm(one);
  await first(one, luz, true);
  changed();
  step("both people finish, each with their own account");
  await press(one);
  await choose(one, luz);
  await type(one, password[luz]);
  await scan(one, luz);
  await confirm(one);
  await form(one);
  changed(luz);
  seeds[luz] = await seedOf(one);
  await signIn(one, luz, password[luz], seeds[luz]);
  assert.deepEqual(await session(one), { status: 200, owner: false, role: "client", guest: true });
  await type(two, password[mar]);
  await first(two, mar, true);
  assert.equal((await session(one)).guest, true, "Until they go on, the session of the other person stays");
  await press(two);
  await choose(two, mar);
  assert.equal((await session(one)).status, 401);
  await type(two, password[mar]);
  await scan(two, mar);
  await confirm(two);
  await form(two);
  changed(mar);
  seeds[mar] = await seedOf(two);
  await signIn(two, mar, password[mar], seeds[mar]);
  assert.deepEqual(await session(two), { status: 200, owner: false, role: "admin", guest: false });
  const clean = await newPage();
  await clean.goto(origin + "/auth/oidc/login");
  await signIn(clean, luz, password[luz], seeds[luz]);
  assert.equal((await session(clean)).guest, true);
  await clean.context().close();

  step("a recovery in the browser of somebody else closes their portal too");
  cli("recover", luz);
  known = factors();
  const recovery = await newTab(two);
  await follow(recovery, luz);
  await first(recovery, luz);
  assert.equal((await session(two)).role, "admin");
  await press(recovery);
  await choose(recovery, luz);
  await closed(recovery, true);
  await type(recovery, password[luz]);
  await first(recovery, luz, true);
  await press(recovery);
  await choose(recovery, luz);
  await type(recovery, password[luz]);
  await scan(recovery, luz);
  await confirm(recovery);
  await form(recovery);
  changed(luz);
  await signIn(recovery, luz, password[luz], await seedOf(recovery));
  assert.equal((await session(recovery)).guest, true);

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
  await press(recovery);
  await choose(recovery, earlier);

  step("a sign-in that another tab replaced says what to do and opens nobody else's portal");
  password[earlier] = secret();
  await type(recovery, password[earlier]);
  await scan(recovery, earlier);
  const phone = await copied(recovery);
  assert.ok(phone === await seedOf(recovery), "The button copied something else");
  // An answer that never came costs a reload, not the account that is already in the app.
  await recovery.route("**/api/v3/flows/executor/**", route => route.fulfill({ status: 503 }), { times: 1 });
  await otp(recovery).fill(await nextCode(phone));
  await press(recovery);
  const lost = recovery.locator("ak-stage-flow-error ak-empty-state > span");
  await lost.waitFor({ state: "attached" });
  assert.equal(await ours(lost), JSON.stringify(copy.reload));
  await recovery.reload();
  await scan(recovery, earlier);
  assert.ok(phone === await seedOf(recovery), "The page gave another key");
  await confirm(recovery);
  await form(recovery);
  changed(earlier);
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
