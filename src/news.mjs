// Reads the GitHub releases and writes the installation's news.json for the build. It uses `gh` with the session of
// whoever builds: the token never reaches the HTML.
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { SITE, installationFile } from "./installation.mjs";

const run = promisify(execFile);

// Keep release bodies as text. renderMarkdown in render.mjs escapes them before
// adding its small formatting subset; never pass them to an HTML/markdown engine.
export function safeReleaseUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "#";
  } catch { return "#"; }
}

export function toNewsItems(releases, { repo, app = null, kind = "novedad" }) {
  return releases
    .filter((r) => !r.draft)
    .map((r) => ({
      kind,
      app,
      repo,
      tag: r.tag_name,
      title: r.name || r.tag_name,
      date: r.published_at ?? r.created_at,
      url: safeReleaseUrl(r.html_url),
      body: String(r.body ?? ""),
    }));
}

async function releasesOf(repo) {
  const { stdout } = await run("gh", ["api", `repos/${repo}/releases?per_page=20`], { maxBuffer: 16 << 20 });
  return JSON.parse(stdout);
}

export async function fetchNews(site) {
  const sources = [
    { ...site.news.notices, kind: "aviso" },
    ...site.news.apps.map((s) => ({ ...s, kind: "novedad" })),
  ];
  const items = [];
  const errors = [];
  for (const source of sources) {
    try {
      items.push(...toNewsItems(await releasesOf(source.repo), source));
    } catch (err) {
      errors.push(`${source.repo}: ${err.stderr?.trim() || err.message}`);
    }
  }
  return { items, errors };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { items, errors } = await fetchNews(SITE);
  for (const e of errors) console.error(`aviso: no se pudieron leer las releases de ${e}`);
  await writeFile(installationFile("news.json"), JSON.stringify({ items }, null, 2) + "\n");
  console.log(`${items.length} noticias en ${installationFile("news.json")}`);
}
