// Presses in the pages of the stand-in for GitHub what a person presses there: «Create GitHub App» and «Install».
import assert from "node:assert/strict";
import { ORGANISATION } from "./git-host.mjs";

const form = (fields) => ({ method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });
const unescape = (text) => text.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** @returns {Promise<{ back: URL, code: string, slug: string }>} where the person is sent, and the application that was created */
export async function createApp(host, { manifest, state = "", organisation = ORGANISATION, name }) {
  const address = `${host.origin}/organizations/${organisation}/settings/apps/new?${new URLSearchParams({ state })}`;
  const page = await fetch(address, form({ manifest: JSON.stringify(manifest) })), html = await page.text();
  assert.equal(page.status, 200, html); assert.match(html, /<button type="submit">Create GitHub App<\/button>/);
  const known = new Set(host.apps.apps.keys()), created = await fetch(address, form({ manifest: unescape(/name="manifest" value="([^"]*)"/.exec(html)[1]), name: name ?? unescape(/name="name" value="([^"]*)"/.exec(html)[1]) }));
  assert.equal(created.status, 302, await created.text());
  const back = new URL(created.headers.get("location"));
  return { back, code: back.searchParams.get("code"), slug: [...host.apps.apps.keys()].find((one) => !known.has(one)) };
}
/** @param {string[] | null} only  the repositories that are chosen, or all */
export async function installApp(host, slug, only = null) {
  const done = await fetch(`${host.origin}/apps/${slug}/installations/new`, form([["selection", only ? "selected" : "all"], ...(only ?? []).map((name) => ["repository", name])]));
  assert.equal(done.status, 302);
  return new URL(done.headers.get("location"));
}
