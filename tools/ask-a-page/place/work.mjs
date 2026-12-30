// A replacement for a working folder, prepared beside it on the same filesystem.
// The container has GNU mv with renameat2: an exchange either leaves both folders in place or swaps them whole.
import { execFile, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import { WORK } from "./paths.mjs";

/** Whoever asks first goes first. If the one that has it is gone, it is free. */
export async function lock(file) {
  for (;;) {
    try { writeFileSync(file, String(process.pid), { flag: "wx" }); break; } catch (error) { if (error.code !== "EEXIST") throw error; }
    try { process.kill(Number(readFileSync(file, "utf8")), 0); await wait(200); } catch { rmSync(file, { force: true }); }
  }
  const free = () => rmSync(file, { force: true });
  process.once("exit", free);
  return () => { process.off("exit", free); free(); };
}

export async function install(dir) {
  await promisify(execFile)("pnpm", ["install", "--frozen-lockfile", "--offline", "--ignore-scripts"], { cwd: dir });
}

export async function stage(name, from, change) {
  const next = mkdtempSync(path.join(WORK, `.${name}-`));
  try {
    cpSync(from, next, { recursive: true, verbatimSymlinks: true, filter: (file) => !["node_modules", "dist", "pictures"].includes(path.relative(from, file)) });
    change?.(next);
    await install(next);
    return next;
  } catch (error) {
    rmSync(next, { recursive: true, force: true });
    throw error;
  }
}

export function exchange(name, next) {
  execFileSync("mv", ["-T", "--exchange", "--no-copy", next, path.join(WORK, name)]);
}
