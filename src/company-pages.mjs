// The pages of the company as it is now. The build writes its name, its logo and its word in every page and script, so a
// change writes them all again, in a folder of the portal's own and with the same program as the installer, and only then
// the portal turns to them. Nobody is signed out and nothing is closed.
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PROGRAM = fileURLToPath(new URL("../deploy/server/build-site.mjs", import.meta.url)), LIMIT = 60_000;

/** @returns {Promise<{ dist: string, remove: () => Promise<void> }>}  rejects when they could not be written whole */
export async function writePages({ company, svg }, { program = PROGRAM, limit = LIMIT } = {}) {
  const folder = await mkdtemp(join(tmpdir(), "oiksys-company-")), remove = () => rm(folder, { recursive: true, force: true });
  try {
    const file = join(folder, "company.json"), dist = join(folder, "dist");
    await writeFile(file, JSON.stringify({ name: company.name, clientNoun: company.noun, logo: svg }));
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [program, dist], { env: { ...process.env, OIKSYS_COMPANY_FILE: file }, stdio: ["ignore", "ignore", "pipe"], timeout: limit });
      let said = "";
      child.stderr.on("data", data => { said = (said + data).slice(-2000); });
      child.on("error", reject);
      child.on("close", code => code === 0 ? resolve() : reject(new Error("The pages could not be written: " + said)));
    });
    return { dist, remove };
  } catch (error) { await remove(); throw error; }
}
