// A stand-in for GitHub on this computer: the few questions the kit and the collector ask it, and real Git behind them
// (`git http-backend`). Its applications are in git-apps.mjs. It lets the example company hand in, open and publish a tool with no organisation, no account
// and no way out to the internet. Nothing of it is used with a real organisation.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes, randomInt } from "node:crypto";
import { once } from "node:events";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gitApps } from "./git-apps.mjs";

export const ORGANISATION = "empresa-ejemplo";
const git = (dir, ...args) => {
  const r = spawnSync("git", ["--git-dir", dir, ...args], { maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(String(r.stderr));
  return r.stdout;
};

/**
 * @param {{ dir: string, port?: number, host?: string, socket?: string, readers?: string[], members?: string[] | null }} options
 *   `readers`: the passes that only read, of the collector. `members`: the ones of the people who upload; with null,
 *   whoever uses this computer uploads without one.
 */
export async function gitHost({ dir, port = 0, host = "127.0.0.1", socket, readers = [], members = null, now = Date.now }) {
  const repositories = new Map(), asked = [], apps = gitApps({ organisation: ORGANISATION, repositories: () => [...repositories.values()], now });
  let last = randomInt(100_000_000, 900_000_000);
  const folder = (one) => join(dir, `${one.id}.git`);
  function create(name, { private: hidden = true } = {}) {
    const one = { id: ++last, name, full_name: `${ORGANISATION}/${name}`, private: hidden };
    mkdirSync(folder(one), { recursive: true });
    const made = spawnSync("git", ["init", "--quiet", "--bare", "--initial-branch=main", folder(one)], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(made.stderr);
    git(folder(one), "config", "http.receivepack", "true");
    repositories.set(name, one);
    return one;
  }

  // Who asks: "reader", "member", "nobody" (no pass) or null (a pass that is not valid). An application reads what it has been given.
  function who(req) {
    const [kind, value = ""] = (req.headers.authorization ?? "").split(" ");
    if (!kind) return members ? "nobody" : "member";
    const pass = kind === "Basic" ? Buffer.from(value, "base64").toString().split(":").slice(1).join(":") : value;
    return readers.includes(pass) || apps.reads(pass) ? "reader" : members?.includes(pass) ? "member" : null;
  }
  async function transfer(req, res, url, one, rest) {
    const child = spawn("git", ["http-backend"], { env: { PATH: process.env.PATH, GIT_PROJECT_ROOT: folder(one), GIT_HTTP_EXPORT_ALL: "1", PATH_INFO: rest,
      REMOTE_USER: "member", REMOTE_ADDR: "127.0.0.1", REQUEST_METHOD: req.method, QUERY_STRING: url.search.slice(1), CONTENT_TYPE: req.headers["content-type"] ?? "",
      ...(req.headers["content-encoding"] ? { HTTP_CONTENT_ENCODING: req.headers["content-encoding"] } : {}), ...(req.headers["git-protocol"] ? { GIT_PROTOCOL: req.headers["git-protocol"] } : {}) }, stdio: ["pipe", "pipe", "ignore"] });
    child.stdin.on("error", () => {});
    req.pipe(child.stdin);
    const parts = [];
    for await (const part of child.stdout) parts.push(part);
    const all = Buffer.concat(parts), end = all.indexOf("\r\n\r\n");
    if (end < 0) return res.writeHead(500).end();
    const headers = Object.fromEntries(all.subarray(0, end).toString().split("\r\n").map((line) => line.split(/:\s*(.*)/s)));
    const status = Number.parseInt(headers.Status ?? "200", 10);
    delete headers.Status;
    res.writeHead(status, headers).end(all.subarray(end + 4));
  }

  const server = createServer(async (req, res) => {
    // Behind the example company, its pages are under an address of the company, and say it.
    const url = new URL(req.url, "http://stand-in"), path = url.pathname, me = who(req), given = apps.reads((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    asked.push(`${req.method} ${path}`);
    try {
      if (await apps.answer(req, res, url, { base: req.headers["x-stand-in-base"] })) return;
      if (me === null) return json(401, { message: "Bad credentials" });
      const sees = (one) => one && (!one.private || (given ? given(one) : me !== "nobody"));
      if (path === "/api/v3/installation/repositories" && given && req.method === "GET") {
        const size = Number(url.searchParams.get("per_page") ?? 30), page = Number(url.searchParams.get("page") ?? 1), all = [...repositories.values()].filter(given);
        return json(200, { total_count: all.length, repositories: all.slice((page - 1) * size, page * size) });
      }
      const upload = path.match(/^\/([^/]+)\/([^/]+)\.git(\/(?:info\/refs|git-upload-pack|git-receive-pack))$/);
      if (upload) {
        const one = upload[1] === ORGANISATION ? repositories.get(upload[2]) : null, writes = upload[3] === "/git-receive-pack" || url.searchParams.get("service") === "git-receive-pack";
        if (!sees(one) || (writes && me !== "member")) return res.writeHead(me === "nobody" ? 401 : 403).end();
        return await transfer(req, res, url, one, upload[3]);
      }
      if (path === `/api/v3/orgs/${ORGANISATION}/repos` && req.method === "GET") {
        const size = Number(url.searchParams.get("per_page") ?? 30), page = Number(url.searchParams.get("page") ?? 1);
        return json(200, [...repositories.values()].filter(sees).slice((page - 1) * size, page * size));
      }
      if (path === `/api/v3/orgs/${ORGANISATION}/repos` && req.method === "POST") {
        if (me !== "member") return json(403, { message: "Resource not accessible" });
        let text = "";
        for await (const part of req) text += part;
        const asks = JSON.parse(text);
        if (repositories.has(asks.name)) return json(422, { message: "Repository creation failed." });
        return json(201, create(asks.name, { private: asks.private === true }));
      }
      const [, name, rest] = path.match(new RegExp(`^/api/v3/repos/${ORGANISATION}/([^/]+)(/.*)?$`)) ?? [];
      const one = repositories.get(name);
      if (!sees(one) || req.method !== "GET") return json(404, { message: "Not Found" });
      if (!rest) return json(200, one);
      if (rest === "/tags") {
        const size = Number(url.searchParams.get("per_page") ?? 30), page = Number(url.searchParams.get("page") ?? 1);
        const tags = git(folder(one), "for-each-ref", "refs/tags", "--format=%(refname:lstrip=2) %(objectname) %(*objectname)").toString().split("\n").filter(Boolean);
        return json(200, tags.map((line) => { const [tag, object, commit] = line.split(" "); return { name: tag, commit: { sha: commit || object } }; }).slice((page - 1) * size, page * size));
      }
      const [, kind, sha] = rest.match(/^\/git\/(trees|blobs|commits)\/([0-9a-f]{40})$/) ?? [];
      if (kind === "commits") {
        const [parents, ...message] = git(folder(one), "show", "-s", "--format=%P%n%B", sha).toString().split("\n");
        return json(200, { sha, message: message.join("\n"), parents: parents ? parents.split(" ").map(sha => ({ sha })) : [] });
      }
      if (kind === "trees") {
        const tree = git(folder(one), "ls-tree", "-r", "-t", "-l", "-z", sha).toString().split("\0").filter(Boolean).map((line) => {
          const [, mode, type, object, size, file] = line.match(/^(\d+) (\w+) (\w+) +(\S+)\t(.*)$/s);
          return { path: file, mode, type, sha: object, ...(type === "blob" ? { size: Number(size) } : {}) };
        });
        return json(200, { sha, tree, truncated: false });
      }
      if (kind === "blobs") return res.writeHead(200, { "content-type": "application/octet-stream" }).end(git(folder(one), "cat-file", "blob", sha));
      return json(404, { message: "Not Found" });
    } catch { if (!res.headersSent) json(404, { message: "Not Found" }); }
  });
  if (socket) server.listen(socket);
  else server.listen(port, host);
  await once(server, "listening");
  const origin = socket ? "http://localhost" : `http://localhost:${server.address().port}`;
  return { address: `${origin}/${ORGANISATION}`, origin, socket, repositories, apps, asked, create, folder: (name) => folder(repositories.get(name)),
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) };
}

// Started by itself (git-host.mjs FOLDER PORT KEY-FILE), it writes in KEY-FILE a pass that only reads, for the collector.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [dir, port, file] = process.argv.slice(2), key = randomBytes(24).toString("base64url");
  try {
    const host = await gitHost({ dir, port: Number(port), readers: [key] });
    writeFileSync(file, key, { mode: 0o600, flag: "wx" });
    console.log(host.address);
  } catch (error) { console.error(error.code ?? "failed"); process.exit(1); }
}
