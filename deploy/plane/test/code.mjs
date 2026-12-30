// Exercise the ordinary Plane sign-in form without printing the one-time code.
export async function requestCode({page, email}) {
  await page.locator("input#email").fill(email);
  await page.locator("form:has(input#email) button[type=submit]").click();
  await page.locator("form[action$='/auth/magic-sign-in/'] input#unique-code").waitFor();
}

export async function signIn({page, email}, codes) {
  await page.locator('input[name=csrfmiddlewaretoken][value]:not([value=""])').waitFor({state: "attached"});
  await page.locator("input#unique-code").fill(codes[email]).catch(() => { throw Error("Code input failed"); });
  const origin = new URL(page.url()).origin;
  const [reply] = await Promise.all([
    page.waitForResponse(r => r.url() === origin + "/auth/magic-sign-in/"),
    page.locator("form:has(input#unique-code) button[type=submit]").click(),
  ]);
  if (reply.status() !== 302) throw Error("Sign-in form returned " + reply.status());
  const target = new URL(reply.headers().location, origin);
  if (target.origin !== origin || target.searchParams.has("error_code")) {
    throw Error("Sign-in refused, status " + Number(target.searchParams.get("error_code")));
  }
  // Use Chromium's verified TLS connection and its session, including through the test edge.
  await page.waitForFunction(async email => {
    const user = await fetch("/api/users/me/");
    return user.ok && (await user.json()).email === email;
  }, email, {polling: 1000});
}
