import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { DEVKIT } from "./preparar.mjs";

export function run(command, args, options = {}) {
  return process.platform === "win32"
    ? spawnSync(command, args.map((arg) => `"${String(arg).replaceAll("\"", "\\\"")}"`), { encoding: "utf8", ...options, shell: true })
    : spawnSync(command, args, { encoding: "utf8", ...options });
}

export function environment() {
  const version = JSON.parse(readFileSync(path.join(DEVKIT, "plantillas/herramienta-ligera/package.json"), "utf8")).packageManager.match(/^pnpm@([^+]+)/)[1];
  const node = run("node", ["--version"]);
  const found = node.status === 0 ? node.stdout.trim() : "no encontrado";
  const nodeOk = node.status === 0 && Number(found.match(/^v?(\d+)/)?.[1]) >= 24;
  console.log(`${nodeOk ? "✔" : "✘"} Node: ${found} (necesitas 24 o posterior).`);
  if (!nodeOk) console.log("  macOS: instala Node desde https://nodejs.org/ o ejecuta brew install node@24\n  Linux: instala Node 24 o posterior desde https://nodejs.org/\n  Windows: instala Node desde https://nodejs.org/ y abre otra terminal.");
  // Running pnpm in the kit avoids project-specific version switching and network downloads.
  const pnpm = run("pnpm", ["--version"], { cwd: os.tmpdir(), env: { ...process.env, COREPACK_ENABLE_NETWORK: "0", npm_config_manage_package_manager_versions: "false" } });
  const pnpmFound = pnpm.status === 0 ? pnpm.stdout.trim() : "no disponible";
  const pnpmOk = /^(?:0|[1-9]\d*)\.\d+\.\d+(?:[-+].*)?$/.test(pnpmFound) && Number(pnpmFound.split(".")[0]) >= 10;
  console.log(`${pnpmOk ? "✔" : "✘"} pnpm: ${pnpmFound} (necesitas 10 o posterior).`);
  if (!pnpmOk) console.log(`  Sin instalar nada global, usa npx -y pnpm@${version} en lugar de pnpm para cada comando.`);
  const git = run("git", ["--version"]);
  const gitOk = git.status === 0;
  console.log(`${gitOk ? "✔" : "✘"} git: ${gitOk ? git.stdout.trim() : "no encontrado"}.`);
  if (!gitOk) console.log("  Instala Git desde https://git-scm.com/downloads y abre otra terminal.");
  const gh = run("gh", ["--version"]);
  console.log(`${gh.status === 0 ? "✔" : "ℹ"} gh: ${gh.status === 0 ? "instalado" : "no encontrado"}; es opcional, solo sirve para proponer desde la terminal.`);
  if (gh.status === 0) console.log("  Para comprobar si tienes sesión, ejecuta gh auth status (requiere conexión).");
  else console.log("  Si quieres usarlo: instala GitHub CLI desde https://cli.github.com/ y ejecuta gh auth login.");
  return nodeOk && pnpmOk && gitOk;
}
