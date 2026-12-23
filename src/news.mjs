// Lee las releases de GitHub y escribe content/news.json para el build.
// Usa `gh` con la sesión de quien construye: el token nunca llega al HTML.
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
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
  const site = JSON.parse(await readFile(join(root, "content/site.json"), "utf8"));
  const { items, errors } = await fetchNews(site);
  for (const e of errors) console.error(`aviso: no se pudieron leer las releases de ${e}`);
  await writeFile(join(root, "content/news.json"), JSON.stringify({ items }, null, 2) + "\n");
  console.log(`${items.length} noticias en content/news.json`);
}
