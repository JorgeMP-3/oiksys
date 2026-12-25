import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tempDir } from "./tmp.mjs";
import { homePage } from "../src/render-layout.mjs";
import { SITE } from "../src/installation.mjs";

export async function account(address, role) {
  const cookies = new Map();
  let csrf;
  async function request(path, body, method = body === undefined ? "GET" : "POST") {
    const response = await fetch(address + path, { method, redirect: "manual", headers: {
      cookie: [...cookies.values()].join("; "), ...(csrf && { "x-csrf-token": csrf }), "content-type": "application/json",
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
  return { request, json, session, page: async () => {
    const response = await request("/next/");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const html = await response.text();
    return { html, data: JSON.parse(/id="ok-data">([^<]+)</.exec(html)[1]) };
  } };
}

// Use the proposal's page even before it replaces the previous home page in the build.
export async function examplePages(t) {
  const dist = await tempDir(t, "work-");
  await mkdir(join(dist, "next/invitado"), { recursive: true });
  await mkdir(join(dist, "tu-proyecto"));
  await writeFile(join(dist, "next/index.html"), homePage({ site: SITE, lockup: "" }));
  for (const dir of ["next/invitado", "tu-proyecto"]) await writeFile(join(dist, dir, "index.html"), "guest");
  return dist;
}
