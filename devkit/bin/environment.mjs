// `./devkit entorno`: what this computer needs to build a tool.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import es from "./es.mjs";
import { DEVKIT } from "./prepare.mjs";

export function run(command, args, options = {}) {
  return process.platform === "win32"
    ? spawnSync(command, args.map((arg) => `"${String(arg).replaceAll("\"", "\\\"")}"`), { encoding: "utf8", ...options, shell: true })
    : spawnSync(command, args, { encoding: "utf8", ...options });
}

export function environment() {
  const version = JSON.parse(readFileSync(path.join(DEVKIT, "templates/light-tool/package.json"), "utf8")).packageManager.match(/^pnpm@([^+]+)/)[1];
  const node = run("node", ["--version"]);
  const found = node.status === 0 ? node.stdout.trim() : es.notFound;
  const nodeOk = node.status === 0 && Number(found.match(/^v?(\d+)/)?.[1]) >= 24;
  console.log(es.node(nodeOk ? "✔" : "✘", found));
  if (!nodeOk) console.log(es.installNode);
  // Running pnpm in the kit avoids project-specific version switching and network downloads.
  const pnpm = run("pnpm", ["--version"], { cwd: os.tmpdir(), env: { ...process.env, COREPACK_ENABLE_NETWORK: "0", npm_config_manage_package_manager_versions: "false" } });
  const pnpmFound = pnpm.status === 0 ? pnpm.stdout.trim() : es.notAvailable;
  const pnpmOk = /^(?:0|[1-9]\d*)\.\d+\.\d+(?:[-+].*)?$/.test(pnpmFound) && Number(pnpmFound.split(".")[0]) >= 10;
  console.log(es.pnpm(pnpmOk ? "✔" : "✘", pnpmFound));
  if (!pnpmOk) console.log(es.installPnpm(version));
  const git = run("git", ["--version"]);
  const gitOk = git.status === 0;
  console.log(es.git(gitOk ? "✔" : "✘", gitOk ? git.stdout.trim() : es.notFound));
  if (!gitOk) console.log(es.installGit);
  const gh = run("gh", ["--version"]);
  console.log(es.gh(gh.status === 0 ? "✔" : "ℹ", gh.status === 0 ? es.installed : es.notFound));
  if (gh.status === 0) console.log(es.ghSession);
  else console.log(es.installGh);
  return nodeOk && pnpmOk && gitOk;
}
