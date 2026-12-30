// The part of the stand-in for GitHub that has to do with its applications (GitHub Apps): the two pages where an owner
// creates one from a manifest and installs it, the one where it is deleted, and what the collector asks as the
// application. It follows GitHub's guides of 30 December 2026, with its words, and refuses what they say it refuses:
//   https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest
//   https://docs.github.com/en/rest/apps/apps
import { createPublicKey, generateKeyPairSync, randomBytes, randomInt, verify } from "node:crypto";
import T from "./git-apps.es.mjs";

const HOUR = 3600_000;
const esc = (text) => String(text).replace(/[&<>"]/g, (one) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[one]);
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:16px}.stand-in{padding:12px;border:2px dashed #b35900;border-radius:8px}h1{font-size:1.5rem}label{display:block;margin:12px 0}input[type=text]{font:inherit;width:100%;box-sizing:border-box;padding:10px}button{font:inherit;font-weight:600;padding:12px 16px;border:0;border-radius:6px;background:#1f7a37;color:#fff;cursor:pointer}button.danger{background:#b3261e}small{display:block}</style></head>
<body><p class="stand-in" lang="es">${T.notice}</p>${body}</body></html>`;

/** @param {{ organisation: string, repositories: () => object[], now?: () => number }} options */
export function gitApps({ organisation, repositories, now = Date.now }) {
  const apps = new Map(), codes = new Map(), tokens = new Map();
  let last = randomInt(1_000_000, 9_000_000);

  // What GitHub refuses of a manifest, as far as its guide says it.
  function wrong(manifest, name) {
    const address = (value) => { try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; } };
    if (!name || name.length > 34) return "Name is too long (maximum is 34 characters)";
    if ([...apps.values()].some((one) => one.name.toLowerCase() === name.toLowerCase())) return "Name is already taken";
    if (!address(manifest.url)) return "Homepage URL must be a valid URL";
    if (!address(manifest.redirect_url)) return "Redirect URL must be a valid URL";
    if (manifest.setup_url && !address(manifest.setup_url)) return "Setup URL must be a valid URL";
    if (manifest.hook_attributes && (!address(manifest.hook_attributes.url) || /^(?:localhost|127\.|\[)/.test(new URL(manifest.hook_attributes.url).hostname))) return "Hook url is not supported because it isn't reachable over the public Internet";
    return null;
  }
  // The application that signs, or null: its key, its two clocks, and never more than ten minutes.
  function signed(pass) {
    const [head, body, signature, extra] = pass.split(".");
    if (extra !== undefined || !signature) return null;
    try {
      const claims = JSON.parse(Buffer.from(body, "base64url")), at = now() / 1000, app = [...apps.values()].find((one) => [one.client_id, one.id, String(one.id)].includes(claims.iss));
      if (!app || JSON.parse(Buffer.from(head, "base64url")).alg !== "RS256" || claims.iat > at || claims.exp <= at || claims.exp > at + 600) return null;
      return verify("sha256", Buffer.from(`${head}.${body}`), createPublicKey(app.pem), Buffer.from(signature, "base64url")) ? app : null;
    } catch { return null; }
  }
  const installation = (app) => ({ id: app.installed.id, app_id: app.id, app_slug: app.slug, account: { login: organisation }, repository_selection: app.installed.all ? "all" : "selected",
    permissions: app.permissions, events: app.events, suspended_at: app.installed.suspended ? new Date(now()).toISOString() : null });

  /** What an installation token sees: a function of a repository, or null if it is not one of ours. */
  function reads(pass) {
    const token = tokens.get(pass), app = token && apps.get(token.slug);
    if (!app?.installed || app.installed.id !== token.installation || app.installed.suspended || token.ends <= now()) return null;
    return (one) => app.installed.all || app.installed.names.includes(one.name);
  }

  /** It answers what is of the applications, and says whether it was. `base`: what goes before the address in the browser. */
  async function answer(req, res, url, { base = "" } = {}) {
    const path = url.pathname, send = (status, title, body) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(page(title, body)); return true; };
    const json = (status, value) => { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value)); return true; };
    const goes = (location) => { res.writeHead(302, { location, "cache-control": "no-store" }).end(); return true; };
    async function sent() { let text = ""; for await (const part of req.setEncoding("utf8")) text += part; return text; }

    const settings = `/organizations/${organisation}/settings/apps`;
    if (path === `${settings}/new` && req.method === "POST") {
      const form = new URLSearchParams(await sent()), state = url.searchParams.get("state") ?? "";
      let manifest;
      try { manifest = JSON.parse(form.get("manifest")); } catch { return send(422, "Invalid manifest", "<h1>Invalid GitHub App configuration</h1><p>The configuration does not appear to be a valid GitHub App manifest.</p>"); }
      const name = form.get("name") ?? manifest.name, problem = wrong(manifest, name);
      if (problem || !form.has("name")) return send(problem && form.has("name") ? 422 : 200, `Create GitHub App for ${organisation}`, `<h1>Create GitHub App for ${esc(organisation)}</h1>
<form method="post" action="${esc(`${base}${settings}/new?${new URLSearchParams({ state })}`)}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(manifest))}">
<label>GitHub App name<input type="text" name="name" value="${esc(name)}"></label>${problem ? `<p role="alert"><b>${esc(problem)}</b></p>` : ""}<button type="submit">Create GitHub App</button></form>`);
      const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), code = randomBytes(20).toString("hex");
      const app = { id: ++last, slug, name, client_id: "Iv23li" + randomBytes(7).toString("hex"), pem: privateKey.export({ type: "pkcs1", format: "pem" }), permissions: { metadata: "read", ...manifest.default_permissions },
        events: manifest.default_events ?? [], setup: manifest.setup_url ?? null, installed: null, hook: manifest.hook_attributes?.active === true, public: manifest.public === true };
      apps.set(slug, app); codes.set(code, { slug, ends: now() + HOUR });
      const back = new URL(manifest.redirect_url);
      back.searchParams.set("code", code);
      if (state) back.searchParams.set("state", state);
      return goes(back.href);
    }
    const mine = path.startsWith(settings + "/") && apps.get(path.slice(settings.length + 1).split("/")[0]);
    if (mine) {
      const own = `${base}${settings}/${mine.slug}`;
      if (path.endsWith("/delete") && req.method === "POST") { apps.delete(mine.slug); return goes(`${base}${settings}`); }
      if (path.endsWith("/advanced")) return send(200, mine.name, `<h1>${esc(mine.name)}</h1><h2>Danger zone</h2><form method="post" action="${esc(own)}/delete"><button class="danger" type="submit">Delete GitHub App</button></form>`);
      return send(200, mine.name, `<h1>${esc(mine.name)}</h1><p>Owned by ${esc(organisation)}</p><p><a href="${esc(`${base}/apps/${mine.slug}/installations/new`)}">Install App</a></p><p><a href="${esc(own)}/advanced">Advanced</a></p>`);
    }
    if (path === settings) return send(200, "GitHub Apps", `<h1>GitHub Apps</h1><ul>${[...apps.values()].map((one) => `<li><a href="${esc(`${base}${settings}/${one.slug}`)}">${esc(one.name)}</a></li>`).join("") || "<li>No GitHub Apps</li>"}</ul>`);
    const [, wanted] = path.match(/^\/apps\/([^/]+)\/installations\/new$/) ?? [], app = apps.get(wanted);
    if (wanted && !app) return send(404, "Page not found", "<h1>404</h1><p>This is not the web page you are looking for.</p>");
    if (wanted && req.method === "POST") {
      const form = new URLSearchParams(await sent()), names = form.getAll("repository");
      app.installed = { id: app.installed?.id ?? ++last, all: form.get("selection") !== "selected", names, suspended: false };
      if (!app.setup) return goes(`${base}${settings}/${app.slug}`);
      const back = new URL(app.setup);
      back.searchParams.set("installation_id", String(app.installed.id));
      back.searchParams.set("setup_action", "install");
      return goes(back.href);
    }
    if (wanted) return send(200, `Install ${app.name}`, `<h1>Install ${esc(app.name)}</h1><p>Install on your organization <b>${esc(organisation)}</b></p><form method="post" action="${esc(`${base}${path}`)}">
<label><input type="radio" name="selection" value="all" checked> <b>All repositories</b><small>This applies to all current <i>and</i> future repositories owned by the resource owner.</small></label>
<label><input type="radio" name="selection" value="selected"> <b>Only select repositories</b><small>Select at least one repository.</small></label>
${repositories().map((one) => `<label><input type="checkbox" name="repository" value="${esc(one.name)}"> ${esc(one.full_name)}</label>`).join("")}
<p>with these permissions:<br>Read access to code and metadata</p><button type="submit">Install</button></form>`);

    const [, code] = path.match(/^\/api\/v3\/app-manifests\/([^/]+)\/conversions$/) ?? [];
    if (code && req.method === "POST") {
      const known = codes.get(code), made = known && known.ends > now() && apps.get(known.slug);
      codes.delete(code);
      if (!made) return json(404, { message: "Not Found" });
      const { id, slug, name, client_id, pem, permissions, events } = made;
      return json(201, { id, slug, name, client_id, pem, permissions, events, owner: { login: organisation, type: "Organization" }, client_secret: "synthetic-client-secret", webhook_secret: "synthetic-webhook-secret" });
    }
    const asked = path === `/api/v3/orgs/${organisation}/installation` && req.method === "GET", [, number] = req.method === "POST" ? path.match(/^\/api\/v3\/app\/installations\/(\d+)\/access_tokens$/) ?? [] : [];
    if (asked || number) {
      const own = signed((req.headers.authorization ?? "").replace(/^Bearer /, ""));
      if (!own) return json(401, { message: "A JSON web token could not be decoded" });
      if (!own.installed || (number && Number(number) !== own.installed.id)) return json(404, { message: "Not Found" });
      if (asked) return json(200, installation(own));
      if (own.installed.suspended) return json(403, { message: "This installation has been suspended" });
      const wants = JSON.parse(await sent() || "{}").permissions ?? own.permissions;
      if (Object.entries(wants).some(([name, level]) => own.permissions[name] !== level && !(level === "read" && own.permissions[name]))) return json(422, { message: "The permissions requested are not granted to this installation." });
      const token = `ghs_${own.id}_${randomBytes(120).toString("base64url")}`, ends = now() + HOUR;
      tokens.set(token, { slug: own.slug, installation: own.installed.id, ends });
      return json(201, { token, expires_at: new Date(ends).toISOString(), permissions: wants, repository_selection: own.installed.all ? "all" : "selected" });
    }
    return false;
  }
  return { apps, tokens, answer, reads };
}
