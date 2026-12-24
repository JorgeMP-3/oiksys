#!/usr/bin/env node
// Every test of OikSys with one command: pnpm test. Some parts: pnpm test portal kit.
//
//     start       the portal is built, the example company starts and its page answers
//     portal      tests/, with a real PostgreSQL when Docker is there
//     connector   mcp/, inside its own image; its widgets, in a real browser
//     kit         devkit/, creating and checking whole tools
//     example     ejemplo/, with its own dependencies
//
// It ends with one line that says which version was tested, when and with what result, and keeps it in
// test-results/history.log next to the whole output of each part. It fails if a test fails, if a part breaks or if a
// part runs no test at all. What is skipped is listed with its reason.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RESULTS = path.join(ROOT, "test-results");
const PARTS = ["start", "portal", "connector", "kit", "example"];

const asked = process.argv.slice(2);
const unknown = asked.filter(name => !PARTS.includes(name));
if (unknown.length) stop(`Unknown part: ${unknown.join(", ")}. There are: ${PARTS.join(", ")}.`);
const parts = PARTS.filter(name => !asked.length || asked.includes(name));

function stop(text) { console.error(text); process.exit(2); }
const output = (command, args) => { const r = spawnSync(command, args, { cwd: ROOT, encoding: "utf8" }); return r.status === 0 ? r.stdout.trim() : null; };

// What is missing is said before starting, not after ten minutes.
const docker = output("docker", ["version", "--format", "{{.Server.Version}}"]);
if (!docker && parts.includes("connector"))
  stop("The connector's tests run inside Docker, and Docker does not answer.\nWithout it: pnpm test start portal kit example");
const playwright = path.join(ROOT, "node_modules/playwright-core/index.mjs");
if (!existsSync(playwright)) stop("The dependencies are not installed. Run: pnpm install --frozen-lockfile");
if (parts.includes("portal") || parts.includes("connector")) {
  const { chromium } = await import(playwright);
  if (!existsSync(chromium.executablePath()))
    stop(`The browser of the tests is not installed. Run: pnpm exec playwright-core install ${process.platform === "linux" ? "--with-deps " : ""}chromium`);
}

let database = null, running = null;
function removeDatabase() { if (database) spawnSync("docker", ["rm", "-f", "-v", database], { stdio: "ignore" }); database = null; }
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {
  if (running) try { process.kill(-running.pid, "SIGTERM"); } catch { /* it had already ended */ }
  removeDatabase();
  process.exit(130);
});

/** A PostgreSQL that lives in memory and only for this run, in the exact version of tools/versions.toml. */
async function startDatabase() {
  const image = readFileSync(path.join(ROOT, "tools/versions.toml"), "utf8").match(/^\[postgresql\][^[]*?^image = "([^"]+)"/m)[1];
  const name = `oiksys-test-db-${randomBytes(4).toString("hex")}`;
  const r = spawnSync("docker", ["run", "-d", "--name", name, "-e", "POSTGRES_PASSWORD=test", "-p", "127.0.0.1::5432", image,
    "-c", "max_connections=300", "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"], { encoding: "utf8" });
  database = name;
  if (r.status !== 0) throw new Error(`PostgreSQL did not start: ${r.stderr.trim()}`);
  const port = output("docker", ["port", name, "5432/tcp"]).match(/:(\d+)/)[1];
  // Over TCP: while it prepares itself it only listens on its own socket.
  for (let i = 0; i < 60; i++) {
    if (output("docker", ["exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"])) return `postgres://postgres:test@127.0.0.1:${port}/postgres`;
    await new Promise(done => setTimeout(done, 500));
  }
  throw new Error("PostgreSQL did not answer in 30 seconds");
}

const logOf = part => path.join(RESULTS, `${part}.log`);
const readLog = part => stripVTControlCharacters(readFileSync(logOf(part), "utf8"));

/** Runs a command with its output in the part's log; true if it ended well. In its own group, to stop it whole. */
function run(part, command, args, { cwd = ROOT, env = {} } = {}) {
  const log = openSync(logOf(part), "a");
  return new Promise(done => {
    running = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", log, log], detached: true });
    running.on("error", error => { appendFileSync(logOf(part), `${error}\n`); done(false); });
    running.on("exit", code => done(code === 0));
  }).finally(() => { closeSync(log); running = null; });
}

// What each tool writes at the end of its run.
const number = (text, expression) => [...text.matchAll(expression)].reduce((sum, m) => sum + Number(m[1]), 0);
const nodeTests = text => ({
  passed: number(text, /^ℹ pass (\d+)$/gm), failed: number(text, /^ℹ (?:fail|cancelled) (\d+)$/gm),
  skipped: [...text.matchAll(/^\s*﹣ (.+) \([\d.]+ms\)(?: # (.*))?$/gm)].map(m => ({ n: 1, reason: m[2] || m[1] })),
});

const HOW = {
  async start() {
    if (!await run("start", "pnpm", ["build"])) return { passed: 0, failed: 1, skipped: [] };
    const answered = await exampleAnswers();
    return { passed: answered ? 1 : 0, failed: answered ? 0 : 1, skipped: [] };
  },
  async portal() {
    const url = process.env.OIKSYS_TEST_PG_URL || (docker ? await startDatabase() : "");
    if (!url) console.log("          without Docker or OIKSYS_TEST_PG_URL: the tests that need a real PostgreSQL are skipped");
    const ok = await run("portal", "pnpm", ["test:portal"], { env: url ? { OIKSYS_TEST_PG_URL: url } : {} });
    removeDatabase();
    return { ok, ...nodeTests(readLog("portal")) };
  },
  async connector() {
    const ok = await run("connector", path.join(ROOT, "mcp/test.sh"), [], { env: { PROFILE_BROWSER_MODULE: new URL(`file://${playwright}`).href } });
    const text = readLog("connector"), count = what => number(text, new RegExp(`^connector: .*?(\\d+) ${what}`, "gm")) + number(text, new RegExp(`^web: .*?ℹ ${{ passed: "pass", failed: "fail", skipped: "skipped" }[what] ?? "-"} (\\d+)`, "gm"));
    return { ok, passed: count("passed"), failed: count("failed") + count("errors"),
      skipped: [...text.matchAll(/^SKIPPED \[(\d+)\] \S+: (.*)$/gm)].map(m => ({ n: Number(m[1]), reason: m[2] })) };
  },
  async kit() { return { ok: await run("kit", "npm", ["test"], { cwd: path.join(ROOT, "devkit") }), ...nodeTests(readLog("kit")) }; },
  async example() {
    const cwd = path.join(ROOT, "ejemplo");
    const ok = await run("example", "pnpm", ["install", "--frozen-lockfile"], { cwd }) && await run("example", "pnpm", ["test"], { cwd });
    const text = readLog("example"), count = what => number(text, new RegExp(`^\\s*Tests .*?(\\d+) ${what}`, "gm")), skipped = count("skipped");
    return { ok, passed: count("passed"), failed: count("failed"), skipped: skipped ? [{ n: skipped, reason: "see test-results/example.log" }] : [] };
  },
};

/** `pnpm start` on a free port: the page of the example company answers, signed in. */
async function exampleAnswers() {
  const log = openSync(logOf("start"), "a");
  running = spawn("pnpm", ["start"], { cwd: ROOT, env: { ...process.env, PORT: "0" }, stdio: ["ignore", log, log], detached: true });
  const child = running;
  let ended = false;
  child.on("exit", () => { ended = true; });
  try {
    for (let i = 0; i < 240 && !ended; i++) {
      const address = readLog("start").match(/^OikSys is ready: (http:\/\/\S+)/m)?.[1];
      if (address) {
        const page = await fetch(address, { signal: AbortSignal.timeout(10_000) }), text = await page.text();
        appendFileSync(logOf("start"), `GET / → ${page.status}, ${text.length} characters\n`);
        return page.status === 200 && /<title>[^<]*OikSys/.test(text);
      }
      await new Promise(done => setTimeout(done, 250));
    }
    return false;
  } catch (error) { appendFileSync(logOf("start"), `${error}\n`); return false; } finally {
    if (!ended) try { process.kill(-child.pid, "SIGTERM"); } catch { /* it had already ended */ }
    closeSync(log); running = null;
  }
}

mkdirSync(RESULTS, { recursive: true });
const commit = output("git", ["describe", "--always", "--abbrev=7", "--dirty", "--exclude=*"]) ?? "unknown";
const began = new Date(), results = {};
for (const part of parts) {
  const t = Date.now();
  closeSync(openSync(logOf(part), "w"));
  process.stdout.write(`${part.padEnd(10)}…\n`);
  let r;
  try { r = await HOW[part](); } catch (error) { appendFileSync(logOf(part), `${error?.stack ?? error}\n`); r = { ok: false, passed: 0, failed: 0, skipped: [] }; removeDatabase(); }
  // A part that ran nothing did not pass.
  r.good = r.ok !== false && r.failed === 0 && r.passed > 0;
  r.skips = r.skipped.reduce((sum, s) => sum + s.n, 0);
  results[part] = r;
  console.log(`${part.padEnd(10)}${r.good ? "ok    " : "FAILED"}  ${r.passed} passed, ${r.failed} failed, ${r.skips} skipped  (${Math.round((Date.now() - t) / 1000)} s)`);
  if (!r.good) {
    const text = readLog(part).trimEnd(), at = text.lastIndexOf("✖ failing tests:");
    console.log(`\n${text.slice(at >= 0 ? at : -4000).slice(0, 8000)}\n\nThe whole output: test-results/${part}.log\n`);
  }
}

const reasons = new Map();
for (const [part, r] of Object.entries(results)) for (const s of r.skipped) { const key = `${part}: ${s.reason}`; reasons.set(key, (reasons.get(key) ?? 0) + s.n); }
if (reasons.size) console.log("\nSkipped, and why:");
for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(5)}  ${reason}`);

const all = Object.values(results), sum = key => all.reduce((total, r) => total + r[key], 0), good = all.every(r => r.good);
const line = [began.toISOString().slice(0, 19) + "Z", commit, good ? "PASS" : "FAIL",
  `${sum("passed")} passed, ${sum("failed")} failed, ${sum("skips")} skipped`,
  parts.length === PARTS.length ? "everything" : `only ${parts.join(" ")}`,
  `${process.platform} ${process.arch}, node ${process.versions.node}, ${results.portal ? (process.env.OIKSYS_TEST_PG_URL || docker ? "real PostgreSQL" : "PostgreSQL in memory") : "no PostgreSQL"}`].join(" · ");
appendFileSync(path.join(RESULTS, "history.log"), line + "\n");
console.log(`\n${line}`);
process.exitCode = good ? 0 : 1;
