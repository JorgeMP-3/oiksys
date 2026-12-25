import { websGuide } from "./render-webs.mjs";
import { shellPage } from "./render-shell.mjs";
import { clientPage } from "./render-client.mjs";
import { incidenciasPage } from "./render-incidencias.mjs";
import { issuesPage } from "./render-frame-issues.mjs";
import { movilGuidePage, movilPage } from "./render-movil.mjs";
// Generates the static site in dist/ from content/ and public/.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { hashOf } from "./asset-hash.mjs";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertCspSafeCss, assertCspSafeHtml } from "./csp.mjs";
import { appPage, connectClickupPage, connectCorreoPage, connectPage, connectPlanePage, layout, resolveUrl } from "./render.mjs";
import { ICONS, rail } from "./rail.mjs";
import { forbiddenPage, unavailablePage } from "./render-stand-in.mjs";
import { appSheetPage, mobileGuidePage, websGuidePage } from "./render-frame-sheets.mjs";
import { interfaceGuidePage } from "./render-frame-guide.mjs";
import { firstDayGuidePage } from "./render-frame-first-day.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import { appsPage, departmentPage, brandLockup, companyLogo, entryPage, frameManifest, framePage, guidesPage as frameGuidesPage, installation, newsPage, notFoundPage, plannerPage, toolsPage, trayPage, profilePage, resultsPage, websPage } from "./render-frame.mjs";
import { IDENTITY_MODULES } from "./identity/jwt.mjs";
import { firstPaintCss, firstPaintPre } from "./frame-first-paint.mjs";
import { applicationsPage, guidesPage, newsroomPage, publicHomePage, searchIndex, videosManifest } from "./pages.mjs";
import { loadPlugins, DEFAULT_PLUGINS_FILE } from "./plugins-manifest.mjs";
import { welcomeBlock, welcomePage } from "./render-welcome.mjs";
import { architectureModel } from "./architecture.mjs";
import { architecturePage, architectureText } from "./render-architecture.mjs";
import { connectClickupFramePage, connectCorreoFramePage, connectHubPage, connectPlaneFramePage, connectionsPage } from "./render-frame-connect.mjs";
import { NOMBRES, carpeta, marcar } from "./marca.mjs";
import { withPreloads } from "./frame-preload.mjs";
import { versionFrameAssets } from "./frame-asset-versions.mjs";
import { localHomePage, localGuestPage, localAdminPage } from "./render-local.mjs";
import { INSTALLATION, SERVICES, INSTALLATION_DIR, SITE, installationFile, installationScript, installationText } from "./installation.mjs";
import { guestPage } from "./render-frame-guest.mjs";
import { buildInterface } from "./build-interface.mjs";
import { allPage, clientsPage, homePage } from "./render-layout.mjs";
import { MATRIX, PROFILE_OPTIONS } from "./installation-roles.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The news of the installation (news.json in its directory). With "example": true they are only samples and the
// news pages show their empty state instead.
export async function loadNews() {
  return { example: false, ...JSON.parse(await readFile(installationFile("news.json"), "utf8")) };
}

// The recordings of Guías are the installation's (guias/video/ in its public files): they show its name and its
// people. A guide whose video is not there is shown as pending, with its script.
export function guidesWithVideos(guides, hasVideo) {
  return { ...guides, guides: guides.guides.map((guide) => {
    if (!guide.video || hasVideo(guide.video)) return guide;
    const { video, duration, chapters, captions_burned, old_interface, ...pending } = guide;
    return pending;
  }) };
}

// The logos are embedded with the grey of the word as currentColor, so that they read in light and in dark. The yellow
// does not change. The symbol is the same with both names; the word is not (oiksys#10).
export async function loadSvg(name, label = "{company} {MARCA}", brand = "nexo") {
  const svg = await readFile(join(root, "public/brand", brand, name), "utf8");
  return svg
    .replace(/\sxmlns="[^"]*"/, "")
    .replace(/\srole="img"\saria-label="[^"]*"/, "")
    .replaceAll('fill="#333333"', 'fill="currentColor"')
    .replace("<svg", `<svg role="img" aria-label="${label}"`)
    .trim();
}

// The files that the HTML links by a fixed name carry ?v=<hash of their content>: if they change, the browser and
// Cloudflare ask for the new one instead of serving their cached one.
export const VERSIONED = ["/_shell/v1/shell.css", "/vistas.css", "/paginas.css", "/styles.css", "/webs.css", "/nexo-theme.css", "/nexo-ui.css", "/app.js", "/nexo-ui.js", "/nexo-pre.js", "/nexus.js", "/art.js", "/art.css", "/shell.js", "/chrome.js", "/welcome.js", "/client.js", "/profile.js", "/profile-model.js", "/incidencias.js", "/incidencias.css", "/movimiento.js", "/movil.js", "/movil.css", "/_frame/v1/pre.js", "/_frame/v1/tokens.css", "/_frame/v1/frame.css", "/_frame/v1/work.css", "/_frame/v1/app/kit.css", "/_frame/v1/app/kit.js", "/_frame/v1/app/home.js", "/_frame/v1/app/clients.js", "/_frame/v1/home.js", "/_frame/v1/all.js", "/_frame/v1/entry.css", "/_frame/v1/frame.js", "/_frame/v1/page.js", "/_frame/v1/guides.js", "/_frame/v1/connect.js", "/_frame/v1/report.js", "/_frame/v1/dept.js", "/_frame/v1/pieces.js", "/_frame/v1/webs.js", "/_frame/v1/webs.css", "/_frame/v1/plan.js", "/_frame/v1/clients.js", "/_frame/v1/profile.js", "/_frame/v1/issues.js", "/_frame/v1/entry.js", "/_frame/v1/guest.js", "/_frame/v1/guest.css", "/brand/favicon.svg", "/brand/favicon-32.png", "/brand/apple-touch-icon.png"];

const POR_MARCA = new RegExp(`([^\\\\/]+)\\.(${NOMBRES.map(carpeta).join("|")})\\.webp$`);

export function versionAssets(html, versions) {
  let out = html;
  for (const [path, v] of Object.entries(versions)) out = out.replaceAll(`"${path}"`, `"${path}?v=${v}"`);
  return out;
}

export function normalizeBasePath(value = "/") {
  if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(value)) throw new Error("PORTAL_BASE_PATH must be an absolute path ending in /, e.g. /nexo/");
  return value;
}

export function withBase(html, basePath = "/") {
  const base = normalizeBasePath(basePath);
  if (base === "/") return html;
  // Only portal navigation and resources. Plane links and /api/ stay at the origin.
  return html.replace(/\b(href|src|poster)=("|')(\/(?!\/)[^"']*)\2/g, (all, attr, quote, path) => {
    const portalPath = /^\/(?:[?#]|$|apps\/|aplicaciones(?:\/|$)|conexiones(?:\/|$)|guias(?:\/|$)|bienvenida(?:\/|$)|conectar(?:\/|$)|noticias(?:\/|$)|incidencias(?:\/|$)|shell(?:\/|$)|_shell\/|tu-proyecto(?:\/|$)|movil(?:\/|$)|brand\/|(?:app\.js|movil\.js|movil\.css|manifest\.webmanifest|chrome\.js|welcome\.js|nexo-ui\.js|nexo-pre\.js|shell\.js|client\.js|profile\.js|profile-model\.js|incidencias\.js|incidencias\.css|nexo-theme\.css|nexo-ui\.css|paginas\.css|styles\.css|webs\.css|search-index\.json|art\.css|art\.js|nexus\.js)(?:[?#]|$))/.test(path);
    return portalPath ? `${attr}=${quote}${base}${path.slice(1)}${quote}` : all;
  });
}

export function cssWithBase(css, basePath = "/") {
  const base = normalizeBasePath(basePath);
  return css.replace(/url\((\s*)(["']?)(\/(?!\/)[^)'"\s]+)\2(\s*)\)/g,
    (_, before, quote, path, after) => `url(${before}${quote}${base}${path.slice(1)}${quote}${after})`);
}

// One output with one visible name. By default, Nexo (the tests and the /nexo/ copy for Plane).
export async function build(outDir = join(root, "dist"), { basePath = process.env.PORTAL_BASE_PATH ?? "/", pluginsFile = process.env.NEXO_PLUGINS_FILE ?? DEFAULT_PLUGINS_FILE, installationPublic = join(INSTALLATION_DIR, "public"), marca = "Nexo" } = {}) {
  basePath = normalizeBasePath(basePath);
  marcar("", marca); // An unknown name cancels before anything is touched.
  // The installation's addresses in the prose too, from the same site.json.
  const contentText = (text) => installationText(marcar(text, marca)), readContent = async (path) => JSON.parse(contentText(await readFile(join(root, path), "utf8")));
  const brand = marca === "Nexo" ? "nexo" : carpeta(marca);
  // Validate before deleting dist: a missing or invalid input cancels the whole build.
  const complete = SERVICES.plane && SERVICES.correo && SERVICES.vault;
  const plugins = complete ? await loadPlugins(pluginsFile) : null, matrix = MATRIX;
  const [apps, routes, news, logo, symbol, allGuides, issuesApp, websApp] = await Promise.all([
    readContent("content/apps.json"),
    readContent("content/connections.json"),
    loadNews(),
    loadSvg(`logo-${brand}-horizontal.svg`, undefined, brand),
    loadSvg("simbolo-nexo.svg"),
    readContent("content/guides.json"),
    readContent("content/incidencias.json"),
    readContent("content/webs.json"),
  ]);
  const site = JSON.parse(contentText(JSON.stringify(SITE)));
  const guides = guidesWithVideos(allGuides, (video) => existsSync(join(installationPublic, "guias/video", `${video}.mp4`)));
  // The OikSys mark of the new frame: inlined so its pieces follow light and dark (oiksys-frame.v1).
  const [mark, wordmark, frameMark] = await Promise.all(["oiksys-mark-small.svg", "oiksys-wordmark.svg", "oiksys-mark.svg"].map(async (file) => (await readFile(join(root, "public/_frame/v1/brand", file), "utf8")).trim()
    // The inlined mark is labelled with the visible name of this output, like every other text of the page.
    .replace('aria-label="OikSys"', 'aria-label="{marca}"')));
  // OikSys goes first, with the company that uses it under it; the company's own logo is for the entry page.
  const frameBrand = brandLockup({ site, mark, wordmark }), logoPath = installation(site).logo;
  const frameCompany = companyLogo({ site, logo: logoPath && await readFile(join(installationPublic, logoPath), "utf8") });
  // Incidencias has a card in Aplicaciones, but it does not enter the catalogue of the profile (apps.json).
  const extra = [...(site.issuesEnabled ? [issuesApp] : []), websApp];
  const welcomeOptions = { apps: [...apps, ...extra], guides, matrix, plugins, site, logo };
  const architectureFile = apps[0]?.architecture;
  if (!/^[a-z0-9-]+\.json$/.test(architectureFile ?? "") || apps.some(app => app.architecture !== architectureFile)) throw new Error("Catalog must link one architecture file");
  const architecture = complete ? architectureModel(await readContent(`content/${architectureFile}`), [...apps,issuesApp,websApp], site) : null;
  if (architecture && !site.issuesEnabled) {
    architecture.apps = architecture.apps.filter(app => app.id !== "issues");
    architecture.nodes = architecture.nodes.filter(node => !["issues","github"].includes(node.id));
    architecture.edges = architecture.edges.filter(edge => ![edge.from,edge.to].some(id => ["issues","github"].includes(id)));
  }
  const architectureSource = contentText(await readFile(join(root, "content/what-lives-where.md"), "utf8"));
  architectureText(architectureSource); // Validate the public text before altering dist.

  const screens = await buildInterface();
  await rm(outDir, { recursive: true, force: true });
  await cp(join(root, "public"), outDir, { recursive: true, filter: source => !/[\\/]art[\\/][^\\/]+\.css$/.test(source) });
  // The screens drawn with the kit, beside the scripts of the frame that open them.
  await cp(screens, join(outDir, "_frame/v1/app"), { recursive: true, filter: source => !source.endsWith(".made-of") });
  // The installation's own files (logo, tab icons, recordings) go on top of the product's.
  if (existsSync(installationPublic)) await cp(installationPublic, outDir, { recursive: true, filter: source => !source.endsWith("-sin-musica.mp4") && !POR_MARCA.test(source) });
  // A poster that shows the visible name has one version per output: <video>.<marca>.webp is published as <video>.webp.
  const videoDir = join(installationPublic, "guias/video");
  for (const file of existsSync(videoDir) ? await readdir(videoDir) : []) {
    const [, video, own] = POR_MARCA.exec(file) ?? [];
    if (own === carpeta(marca)) await cp(join(videoDir, file), join(outDir, "guias/video", `${video}.webp`));
  }
  // The styles of the illustrations go in a single file: the common ones and, after them, those of each app.
  const artCss = (await readdir(join(root, "public/art"))).filter(f => f.endsWith(".css")).sort((a, b) => (a === "base.css" ? -1 : b === "base.css" ? 1 : a.localeCompare(b)));
  // The portal's scripts write the name with markers; each output gets its own, before the versions are added.
  for (const file of await readdir(outDir, { recursive: true })) {
    if (!/\.(?:js|json|webmanifest)$/.test(file) || file.startsWith("vendor/")) continue;
    let source = await readFile(join(outDir, file), "utf8");
    // The browser and the BFF validate the same proposals. Ship only the two public lists to the browser.
    if (file === "profile-model.js") source = source.replace('import { PROFILE_OPTIONS } from "../src/installation-roles.mjs";',
      () => `const PROFILE_OPTIONS = ${JSON.stringify(PROFILE_OPTIONS)};`);
    // The installation's addresses too, from the same site.json.
    const own = file.endsWith(".js") ? installationScript(source) : source;
    if (/\{(?:marca|MARCA|company|COMPANY)\}/.test(own)) await writeFile(join(outDir, file), marcar(own, marca));
    else if (file === "profile-model.js" || own !== source) await writeFile(join(outDir, file), own);
  }
  if (!SERVICES.plane) {
    // The legacy mobile dashboard reads projects. A home-screen icon must open the installed home page.
    const path = join(outDir, "manifest.webmanifest"), manifest = JSON.parse(await readFile(path, "utf8"));
    await writeFile(path, JSON.stringify({ ...manifest, start_url: "./next/", short_name: site.installation.name,
      description: site.installation.name }));
  }
  await writeFile(join(outDir, "art.css"), (await Promise.all(artCss.map(f => readFile(join(root, "public/art", f), "utf8")))).join("\n"));
  await writeFile(join(outDir, "roles.json"), JSON.stringify({ ...matrix, sections: matrix.sections.map(({ preferences, ...section }) => section) }));
  // Contract v1 of the shell for the modules: the bar already painted, with the visible name of this output.
  await writeFile(join(outDir, "_shell/v1/nav.json"), JSON.stringify({ version: 1, rail: withBase(marcar(rail({ logo, site, matrix }), marca), basePath) }));
  await writeFile(join(outDir, "build-metadata.json"), JSON.stringify({ plugins: plugins?.source ?? null }));
  await writeFile(join(outDir, "search-index.json"), marcar(JSON.stringify(complete ? searchIndex({ apps, extra, guides, site }) : []), marca));
  await mkdir(join(outDir, "guias"), { recursive: true });
  await writeFile(join(outDir, "guias/videos.json"), JSON.stringify(videosManifest(guides)));

  const common = { site, lockup: frameBrand };
  const entry = entryPage({ ...common, mark: frameMark, company: frameCompany, ownOnly: !SERVICES.plane });
  const pages = !complete ? {
    "index.html": entry,
    "next/entrada/index.html": entry,
    "next/index.html": homePage(common),
    "next/todo/index.html": allPage(common),
    "next/clientes/index.html": clientsPage(common),
    "next/herramientas/index.html": toolsPage(common),
    "next/perfil/index.html": profilePage({ ...common, local: !SERVICES.plane, guides: false }),
    "next/noticias/index.html": newsPage({ ...common, news, apps: [] }),
    "next/invitado/index.html": SERVICES.plane ? guestPage({ ...common, guides }) : localGuestPage(common),
    "tu-proyecto/index.html": SERVICES.plane ? clientPage({ logo, guides }) : localGuestPage(common),
    "404.html": notFoundPage(common),
    ...(site.issuesEnabled ? { "next/incidencias/index.html": issuesPage(common) } : {}),
    ...(matrix.sections.some(section => section.id === "webs") ? { "next/webs/index.html": websPage(common) } : {}),
    ...(SERVICES.plane ? {
      "next/planificador/index.html": plannerPage(common),
      "next/bandeja/index.html": trayPage(common),
      "next/estudio/index.html": departmentPage({ ...common, section: "studio" }),
      "next/paid-media/index.html": departmentPage({ ...common, section: "paid" }),
      "next/resultados/index.html": resultsPage(common),
      "next/conectar/plane/index.html": connectPlaneFramePage(common),
    } : {}),
    ...(SERVICES.correo ? { "next/conectar/correo/index.html": connectCorreoFramePage(common) } : {}),
  } : {
    // At the root, the front page with no session; under /nexo/ (Plane's proxy) the personal front page stays.
    "index.html": publicHomePage({ apps, site, logo, symbol }),
    // The new frame behind OIKSYS_BFF_NEW_FRAME (#946): without the flag the BFF does not serve them.
    "next/index.html": homePage(common),
    "next/todo/index.html": allPage(common),
    "next/entrada/index.html": entryPage({ site, lockup: frameBrand, mark: frameMark, company: frameCompany }),
    // Not an address: the BFF serves it to a guest at whatever page they ask for.
    "next/invitado/index.html": guestPage({ site, lockup: frameBrand, guides }),
    "next/noticias/index.html": newsPage({ site, lockup: frameBrand, news, apps }),
    "next/guias/index.html": frameGuidesPage({ site, lockup: frameBrand, guides }),
    "next/guias/interfaz/index.html": interfaceGuidePage({ site, lockup: frameBrand, matrix }),
    "next/guias/primer-dia/index.html": firstDayGuidePage({ site, lockup: frameBrand, matrix }),
    "next/planificador/index.html": plannerPage({ site, lockup: frameBrand }),
    "next/clientes/index.html": clientsPage(common),
    "next/herramientas/index.html": toolsPage({ site, lockup: frameBrand }),
    "next/bandeja/index.html": trayPage({ site, lockup: frameBrand }),
    "next/estudio/index.html": departmentPage({ site, lockup: frameBrand, section: "studio" }),
    "next/paid-media/index.html": departmentPage({ site, lockup: frameBrand, section: "paid" }),
    "next/webs/index.html": websPage({ site, lockup: frameBrand }),
    "next/perfil/index.html": profilePage({ site, lockup: frameBrand, matrix, plugins }),
    "next/resultados/index.html": resultsPage({ site, lockup: frameBrand }),
    "next/aplicaciones/index.html": appsPage({ site, lockup: frameBrand, apps: [...apps, ...extra], guides }),
    "next/conexiones/index.html": connectionsPage({ site, lockup: frameBrand, model: architecture, text: architectureSource }),
    "next/conectar/index.html": connectHubPage({ site, lockup: frameBrand }),
    "next/conectar/plane/index.html": connectPlaneFramePage({ site, lockup: frameBrand }),
    "next/conectar/correo/index.html": connectCorreoFramePage({ site, lockup: frameBrand }),
    "next/conectar/clickup/index.html": connectClickupFramePage({ site, lockup: frameBrand }),
    "404.html": notFoundPage({ site, lockup: frameBrand }),
    "shell/index.html": shellPage({ logo, site, roles: matrix, apps: [...apps, ...extra], guides, welcome: welcomeBlock({ ...welcomeOptions, compact: true }) }),
    "bienvenida/index.html": welcomePage(welcomeOptions),
    "tu-proyecto/index.html": clientPage({ logo, guides }),
    "movil/index.html": movilPage({ logo }),
    "guias/movil/index.html": movilGuidePage({ apps, site, logo }),
    "aplicaciones/index.html": applicationsPage({ apps, extra, guides, site, logo, routes }),
    "conexiones/index.html": architecturePage({ model:architecture, text:architectureSource, apps, site, logo }),
    "guias/webs/index.html": websGuide({ logo, apps, site }),
    "apps/webs/index.html": appPage({ app: websApp, apps, site, logo }),
    "guias/index.html": guidesPage({ apps, guides, site, logo }),
    "noticias/index.html": newsroomPage({ apps, news, site, logo }),
    ...(site.issuesEnabled ? { "incidencias/index.html": incidenciasPage({ apps, site, logo }) } : {}),
    ...(site.issuesEnabled ? { "next/incidencias/index.html": issuesPage({ site, lockup: frameBrand }) } : {}),
    "conectar/index.html": connectPage({ apps, site, logo }),
    "conectar/plane/index.html": connectPlanePage({ apps, site, logo }),
    "conectar/correo/index.html": connectCorreoPage({ apps, site, logo }),
    "conectar/clickup/index.html": connectClickupPage({ apps, site, logo }),
  };
  if (!SERVICES.plane && matrix.sections.some(section => section.id === "administration")) {
    const team = join(outDir, "equipo");
    await cp(join(root, "modulos/equipo/web"), team, { recursive: true });
    await writeFile(join(team, "installation.js"), `export const LOGIN = ${JSON.stringify(INSTALLATION.login)}, PLANE = null;\n`);
    await writeFile(join(team, "marca.js"), marcar('export const MARCA = "{marca}";\n', marca));
    pages["equipo/index.html"] = localAdminPage({ ...common, matrix });
  }
  if (complete) for (const app of apps) pages[`apps/${app.id}/index.html`] = appPage({ app, apps, site, logo });
  // The same sheets and written guides as pages of the new frame (src/render-frame-sheets.mjs), one for each of pages.js.
  const sheets = { "guia-webs": () => websGuidePage({ site, lockup: frameBrand }), "guia-movil": () => mobileGuidePage({ site, lockup: frameBrand }),
    ...Object.fromEntries([...apps, websApp].map((app) => [`app-${app.id}`, () => appSheetPage({ site, lockup: frameBrand, app, model: architecture, guides })])) };
  if (complete) for (const [key, address] of Object.entries(PAGES)) {
    if (!/^(app|guia)-/.test(key)) continue;
    const today = address.slice("/next/".length) + "index.html";
    if (!pages[today] || !sheets[key]) throw new Error(`pages.js: ${key} has no page of today at /${today}`);
    pages[`next/${today}`] = sheets[key]();
  }
  for (const section of matrix.sections.filter(s => s.status === "module"))
    pages[`_shell/no-disponible/${section.id}/index.html`] = unavailablePage({ section, site });
  for (const id of Object.keys(IDENTITY_MODULES)) {
    const section = matrix.sections.find(s => s.status === "module" && s.href === `/${id}/`) ?? { id, label: id === "issues" ? "Incidencias" : id };
    pages[`_shell/sin-acceso/${id}/index.html`] = forbiddenPage({ section, logo, site });
  }

  await writeFile(join(outDir, "profile-catalog.json"), JSON.stringify({
    apps: (complete ? apps : []).map(app => ({ id: app.id, name: app.name, audience: app.audience,
      activation_url: app.activation_url == null ? null : resolveUrl(app.activation_url, site),
      help_url: app.help_url == null ? null : resolveUrl(app.help_url, site),
      recommendations: app.recommendations?.map(item => ({ ...item,
        activation_url: item.activation_url == null ? null : resolveUrl(item.activation_url, site),
        help_url: item.help_url == null ? null : resolveUrl(item.help_url, site),
      })),
    })),
    news: news.items.map(({ app, repo, tag, title, date, url }) => ({ app, repo, tag, title, date, url })),
    example: Boolean(news.example),
  }));

  for (const name of ["styles.css", "nexo-theme.css", "nexo-ui.css", "webs.css", "vistas.css", "paginas.css", "incidencias.css", "movil.css"]) {
    const cssFile = join(outDir, name);
    const css = cssWithBase(await readFile(cssFile, "utf8"), basePath);
    assertCspSafeCss(css, name);
    await writeFile(cssFile, css);
  }

  // The frame's modules import each other by relative path: each import carries the hash of what it loads,
  // leaves first, so a release never mixes two versions. The icons are the rail's own set.
  const frameDir = join(outDir, "_frame/v1");
  await writeFile(join(frameDir, "icons.js"), `export default ${JSON.stringify(ICONS)};\n`);
  // What a module's page needs to put the frame around itself (mount.js), with this output's visible name.
  await writeFile(join(frameDir, "frame.json"), marcar(JSON.stringify(frameManifest({ site, lockup: frameBrand })), marca));
  // pre.js runs before the first paint on every page, also on pages the build does not render: the installation's
  // default theme travels with it, so a module's page does not flash the other theme.
  await writeFile(join(frameDir, "pre.js"), `document.documentElement.dataset.okThemeDefault ||= ${JSON.stringify(installation(site).theme)};\n${await readFile(join(frameDir, "pre.js"), "utf8")}`);
  for (const css of ["tokens.css", "frame.css", "entry.css", "guest.css", "webs.css", "bridge.css", "work.css", "app/kit.css"]) assertCspSafeCss(await readFile(join(frameDir, css), "utf8"), `_frame/v1/${css}`);
  // The frame's own fonts are linked with the hash of their bytes, like its scripts and stylesheets, so the BFF
  // serves them as immutable (src/serve.mjs). Done before anything else reads tokens.css: the one stylesheet of the
  // bridge and the first paint of the v1 shell are made from it and carry the same addresses.
  // The installation's own theme ("company") is one more set of values, after the product's.
  let tokens = `${await readFile(join(frameDir, "tokens.css"), "utf8")}\n${await readFile(installationFile("theme.css"), "utf8")}`;
  assertCspSafeCss(tokens, "theme.css");
  for (const font of new Set([...tokens.matchAll(/url\("fonts\/([^"?/]+\.woff2)"\)/g)].map(([, name]) => name)))
    tokens = tokens.replaceAll(`url("fonts/${font}")`, `url("fonts/${font}?v=${await hashOf(join(frameDir, "fonts", font))}")`);
  await writeFile(join(frameDir, "tokens.css"), tokens);
  // The bridge runs on every module page of a person who uses the new frame, so it is kept light: pre.js as a
  // function the bridge calls when it puts the rail (a module the browser keeps, not a script asked on every page)
  // and one stylesheet (fonts are named relative to this folder in all three).
  await writeFile(join(frameDir, "pre-run.js"), `export function pre() {\n${await readFile(join(frameDir, "pre.js"), "utf8")}\n}\n`);
  await writeFile(join(frameDir, "bridge.all.css"), (await Promise.all(["tokens.css", "frame.css", "bridge.css"].map((css) => readFile(join(frameDir, css), "utf8")))).join("\n"));
  // A module page that links the v1 shell is born with the frame's look when this browser uses the new frame: the
  // served v1 shell.css and pre.js get the frame's tokens, the mapping and the frame's own pre.js, all keyed on the
  // mark (src/frame-first-paint.mjs). Without the mark both files behave as their sources.
  const shellDir = join(outDir, "_shell/v1"), mapping = await readFile(join(root, "src/frame-first-paint.css"), "utf8");
  assertCspSafeCss(mapping, "src/frame-first-paint.css");
  await writeFile(join(shellDir, "shell.css"), (await readFile(join(shellDir, "shell.css"), "utf8")) + firstPaintCss(await readFile(join(frameDir, "tokens.css"), "utf8"), mapping));
  await writeFile(join(shellDir, "pre.js"), (await readFile(join(shellDir, "pre.js"), "utf8")) + firstPaintPre(await readFile(join(frameDir, "pre.js"), "utf8")));
  // Not linked by anyone: the BFF serves it in the place of pre.js when the usual addresses lead to the new frame,
  // so whoever lands first on a module page carries the mark and gets the new rail at once.
  await writeFile(join(shellDir, "pre.default.js"), `try { localStorage.setItem("ok:frame", "next"); } catch {}\n${await readFile(join(shellDir, "pre.js"), "utf8")}`);
  const artModules = (await readdir(join(outDir, "art"))).filter(f => f.endsWith(".js")).map(f => `/art/${f}`);
  const entries = [...VERSIONED, ...artModules];
  const versions = Object.fromEntries(await versionFrameAssets(outDir, entries));
  for (const path of entries) versions[path] ??= await hashOf(join(outDir, path));
  for (const [path, html] of Object.entries(pages)) {
    const file = join(outDir, path);
    await mkdir(dirname(file), { recursive: true });
    // A frame page names every module its entry script will import, with the address the import itself carries.
    const document = await withPreloads(withBase(versionAssets(marcar(html, marca), versions), basePath), outDir);
    assertCspSafeHtml(document, path);
    await writeFile(file, document);
  }
  return { outDir, pages: Object.keys(pages), example: Boolean(news.example) };
}

// For the BFF: one output per visible name, dist/oiksys and dist/nexo; the server serves that of the setting.
export async function buildAll(distDir = join(root, "dist"), options = {}) {
  await rm(distDir, { recursive: true, force: true });
  const results = [];
  for (const marca of NOMBRES) results.push(await build(join(distDir, carpeta(marca)), { ...options, marca }));
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // The /nexo/ copy for Plane is a single output; the portal at the root has both.
  const results = normalizeBasePath(process.env.PORTAL_BASE_PATH ?? "/") === "/" ? await buildAll() : [await build()];
  for (const { outDir, pages, example } of results) console.log(`${pages.length} páginas en ${outDir}${example ? " (noticias de ejemplo)" : ""}`);
}
