import assert from "node:assert/strict";

export async function account(address, role) {
  const cookies = new Map();
  let csrf;
  async function request(path, body, method = body === undefined ? "GET" : "POST", accept) {
    const response = await fetch(address + path, { method, redirect: "manual", headers: {
      cookie: [...cookies.values()].join("; "), ...(csrf && { "x-csrf-token": csrf }), "content-type": "application/json", ...(accept && { accept }),
    }, body: JSON.stringify(body) });
    for (const set of response.headers.getSetCookie()) cookies.set(set.split("=")[0], set.split(";")[0]);
    return response;
  }
  async function json(path, body, status = 200, method) {
    const response = await request(path, body, method);
    assert.equal(response.status, status, path);
    return response.json();
  }
  const login = await request("/next/?rol=" + role);
  assert.equal(login.status, 302);
  assert.equal(login.headers.get("location"), "/next/");
  const session = await json("/auth/session");
  csrf = session.csrf_token;
  async function checkLinks({ html, data }) {
    const addresses = new Set(data.catalogue.flatMap(group => group.items.map(item => item.href)));
    for (const [nav] of html.matchAll(/<nav class="ok-(?:menu|topnav)[^"]*"[^>]*>.*?<\/nav>/gs)) {
      for (const [, href] of nav.matchAll(/href="([^"]+)"/g)) addresses.add(href);
    }
    assert.ok(addresses.has("/next/todo/"));
    for (const href of addresses) {
      const target = new URL(href, address);
      assert.equal(target.origin, address, "The examples stay local");
      const response = await request(target.pathname + target.search);
      assert.equal(response.status, 200, role + " " + href);
      const body = await response.text();
      if (!target.pathname.startsWith("/next/")) continue;
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.ok(body.includes('id="ok-data">') && body.includes(session.user.id), role + " " + href);
      assert.doesNotMatch(body, /<!--ok:menu-->/);
    }
  }
  return { request, json, session, checkLinks, page: async () => {
    const response = await request("/next/");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const html = await response.text();
    return { html, data: JSON.parse(/id="ok-data">([^<]+)</.exec(html)[1]) };
  } };
}

export async function checkGuest(person) {
  const response = await person.request("/next/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /data-ok-guest|data-local-greeting/);
  assert.doesNotMatch(html, /id="ok-data"|class="ok-menu/);
}
