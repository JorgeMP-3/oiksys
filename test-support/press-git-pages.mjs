// Presses in the pages of the stand-in for GitHub what a person presses there: «Create GitHub App» and «Install».
import assert from "node:assert/strict";
import { request } from "node:http";
import { ORGANISATION } from "./git-host.mjs";

const form = (fields) => ({ method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });
const unescape = (text) => text.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

// On a rehearsal of an installation the stand-in is only behind a socket.
const send = (host, address, options) => (!host.socket ? fetch(address, options) : new Promise((done, fail) => {
  const { pathname, search } = new URL(address);
  request({ socketPath: host.socket, path: pathname + search, method: options.method, headers: options.headers }, async (res) => {
    let text = ""; for await (const part of res.setEncoding("utf8")) text += part;
    done(new Response(text, { status: res.statusCode, headers: res.headers }));
  }).on("error", fail).end(String(options.body));
}));

/** @returns {Promise<{ back: URL, code: string, slug: string }>} where the person is sent, and the application that was created */
export async function createApp(host, { manifest, state = "", organisation = ORGANISATION, name }) {
  const address = `${host.origin}/organizations/${organisation}/settings/apps/new?${new URLSearchParams({ state })}`;
  const page = await send(host, address, form({ manifest: JSON.stringify(manifest) })), html = await page.text();
  assert.equal(page.status, 200, html); assert.match(html, /<button type="submit">Create GitHub App<\/button>/);
  const known = new Set(host.apps.apps.keys()), created = await send(host, address, form({ manifest: unescape(/name="manifest" value="([^"]*)"/.exec(html)[1]), name: name ?? unescape(/name="name" value="([^"]*)"/.exec(html)[1]) }));
  assert.equal(created.status, 302, await created.text());
  const back = new URL(created.headers.get("location"));
  return { back, code: back.searchParams.get("code"), slug: [...host.apps.apps.keys()].find((one) => !known.has(one)) };
}
/** @param {string[] | null} only  the repositories that are chosen, or all */
export async function installApp(host, slug, only = null) {
  const done = await send(host, `${host.origin}/apps/${slug}/installations/new`, form([["selection", only ? "selected" : "all"], ...(only ?? []).map((name) => ["repository", name])]));
  assert.equal(done.status, 302);
  return new URL(done.headers.get("location"));
}
