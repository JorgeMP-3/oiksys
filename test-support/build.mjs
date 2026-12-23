// The build of the tests: the example installation with a synthetic recording for each video of the guides. The
// repository has no recordings (they are the installation's), so without this the players would never be tried.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build as buildPortal, buildAll as buildPortals } from "../src/build.mjs";
import { INSTALLATION_DIR } from "../src/installation.mjs";
import { NOMBRES, carpeta } from "../src/marca.mjs";

export const pluginsFixture = new URL("./plugins-fixture.json", import.meta.url);
const recording = fileURLToPath(new URL("./recording/", import.meta.url));
const { guides } = JSON.parse(await readFile(new URL("../content/guides.json", import.meta.url), "utf8"));
const TRACK = "WEBVTT\n\n00:00.000 --> 00:04.000\nGrabación de prueba\n";

// The poster of «Así funciona» shows the visible name, so it has one file per name. Each poster is different.
const poster = await readFile(join(recording, "poster.webp"));
export const posterOf = (name) => Buffer.concat([poster, Buffer.from(name)]);

/** The public files of the example installation, plus the recordings, in `directory`. */
export async function installationWithRecordings(directory) {
  await cp(join(INSTALLATION_DIR, "public"), directory, { recursive: true });
  const videos = join(directory, "guias/video");
  await mkdir(videos, { recursive: true });
  for (const { video } of guides.filter((guide) => guide.video)) {
    await cp(join(recording, "recording.mp4"), join(videos, `${video}.mp4`));
    await writeFile(join(videos, `${video}.vtt`), TRACK);
    for (const name of [video, `${video}-mini`]) {
      const files = video === "nexo" ? NOMBRES.map((marca) => `${name}.${carpeta(marca)}.webp`) : [`${name}.webp`];
      for (const file of files) await writeFile(join(videos, file), posterOf(file));
    }
  }
  // An editing copy, as an installation keeps it beside the published one.
  await cp(join(recording, "recording.mp4"), join(videos, "claude-sin-musica.mp4"));
  return directory;
}

async function withRecordings(run, options) {
  if (options.installationPublic) return run(options);
  const directory = await mkdtemp(join(tmpdir(), "installation-"));
  try { return await run({ ...options, installationPublic: await installationWithRecordings(directory) }); }
  finally { await rm(directory, { recursive: true, force: true }); }
}
export const build = (directory, options = {}) =>
  withRecordings((all) => buildPortal(directory, { pluginsFile: pluginsFixture, ...all }), options);
export const buildAll = (directory, options = {}) =>
  withRecordings((all) => buildPortals(directory, { pluginsFile: pluginsFixture, ...all }), options);
