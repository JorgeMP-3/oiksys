// Generates the static site in dist/oiksys/ from content/ and public/.
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { hashOf } from "./asset-hash.mjs";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertCspSafeCss, assertCspSafeHtml } from "./csp.mjs";
import { APP_ICONS, ICONS } from "./icons.mjs";
import { forbiddenPage, guestForbiddenPage, unavailablePage } from "./render-stand-in.mjs";
import { appSheetPage, mobileGuidePage, websGuidePage } from "./render-frame-sheets.mjs";
import { interfaceGuidePage } from "./render-frame-guide.mjs";
import { firstDayGuidePage } from "./render-frame-first-day.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import { accessDeniedPage, appsPage, departmentPage, brandLockup, companyLogo, entryPage, frameManifest, installation, notFoundPage, plannerPage, toolsPage, trayPage, resultsPage } from "./render-frame.mjs";
import { websPage } from "./render-webs-page.mjs";
import { IDENTITY_MODULES, MODULE_PATHS, INSTALLED } from "./modules.mjs";
import { firstPaintCss, firstPaintPre } from "./frame-first-paint.mjs";
import { videosManifest } from "./guides.mjs";
import { loadPlugins, DEFAULT_PLUGINS_FILE } from "./plugins-manifest.mjs";
import { currentSettings } from "./settings.mjs";
import { architectureModel } from "./architecture.mjs";
import { architectureText } from "./render-architecture.mjs";
import { connectClickupFramePage, connectMailFramePage, connectHubPage, connectPlaneFramePage, connectionsPage } from "./render-frame-connect.mjs";
import { withNames, withProduct } from "./product-name.mjs";
import { withPreloads } from "./frame-preload.mjs";
import { versionFrameAssets } from "./frame-asset-versions.mjs";
import { MATRIX, PROFILE_OPTIONS, BASE_MATRIX, publicRoles } from "./installation-roles.mjs";
import { guestPage } from "./render-frame-guest.mjs";
import { frameLibraries } from "./frame-libraries.mjs";
import { allPage, clientsPage, homePage, moduleFrame, toolPage } from "./render-layout.mjs";
import { adminPage } from "./render-admin.mjs";
import { profilePage } from "./render-profile.mjs";
import { connectionsText, guideTitles, helpPage } from "./render-help.mjs";
import { catalogue, clientText, invited } from "../public/_frame/v1/client-words.js";
import { BUILT_NOUN, CHANGED, CLIENT_NOUN, COMPANY, COMPANY_THEME, INSTALLATION, SERVICES, INSTALLATION_DIR, SITE, installationFile, installationScript, installationText } from "./installation.mjs";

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

// The files that the HTML links by a fixed name carry ?v=<hash of their content>: if they change, the browser and
// Cloudflare ask for the new one instead of serving their cached one.
export const VERSIONED = ["pre.js", "home.js", "all.js", "tool.js", "tokens.css", "frame.css", "work.css", "entry.css", "guest.css", "webs.css", "frame.js", "page.js", "guides.js", "connect.js", "report.js", "dept.js", "pieces.js", "webs.js", "plan.js", "clients.js", "admin.js", "admin.css", "company.css", "profile.js", "issues.js", "entry.js", "guest.js", "help.js", "help.css", "profile.css"].map((file) => `/_frame/v1/${file}`)
  .concat("/brand/favicon.svg", "/brand/favicon-32.png", "/brand/apple-touch-icon.png");

// A poster that shows the name of the product: an installation made for the versions with two names has one for each.
const NAMED_POSTER = /([^\\/]+)\.(oiksys|nexo)\.webp$/;

export function versionAssets(html, versions) {
  let out = html;
  for (const [path, v] of Object.entries(versions)) out = out.replaceAll(`"${path}"`, `"${path}?v=${v}"`);
  return out;
}

export async function build(outDir = join(root, "dist/oiksys"), { pluginsFile = currentSettings().OIKSYS_PLUGINS_FILE ?? DEFAULT_PLUGINS_FILE, installationPublic = join(INSTALLATION_DIR, "public") } = {}) {
  // The installation's addresses in the prose too, from the same site.json, and its word for the clients. The word first, in
  // the texts of ours: the names and the addresses of the company go in after it, and are read as it wrote them.
  const contentText = (text) => installationText(withNames(text)), readContent = async (path) => JSON.parse(contentText(JSON.stringify(catalogue(JSON.parse(await readFile(join(root, path), "utf8"))))));
  // Validate before deleting dist: a missing or invalid input cancels the whole build.
  // An installation without Plane, mail or the password manager has neither the catalogue of applications nor its guides.
  const complete = SERVICES.plane && SERVICES.correo && SERVICES.vault;
  const plugins = complete ? await loadPlugins(pluginsFile) : null, matrix = MATRIX;
  const [apps, news, allGuides, issuesApp, websApp] = await Promise.all([
    readContent("content/apps.json"),
    loadNews(),
    readContent("content/guides.json"),
    readContent("content/incidencias.json"),
    readContent("content/webs.json"),
  ]);
  const site = JSON.parse(contentText(JSON.stringify(SITE)));
  const guides = guidesWithVideos(allGuides, (video) => existsSync(join(installationPublic, "guias/video", `${video}.mp4`)));
  // The OikSys mark of the frame: inlined so its pieces follow light and dark (oiksys-frame.v1).
  const [mark, wordmark, frameMark] = await Promise.all(["oiksys-mark-small.svg", "oiksys-wordmark.svg", "oiksys-mark.svg"].map(async (file) => (await readFile(join(root, "public/_frame/v1/brand", file), "utf8")).trim()));
  // OikSys goes first, with the company that uses it under it; the company's own logo is for the entry page.
  const frameBrand = brandLockup({ site, mark, wordmark }), logoPath = installation(site).logo;
  const frameCompany = companyLogo({ site, logo: logoPath && (CHANGED?.logo ?? await readFile(join(installationPublic, logoPath), "utf8")) });
  // Incidencias has a card in Aplicaciones, but it does not enter the catalogue of the profile (apps.json).
  const extra = [...(site.issuesEnabled ? [issuesApp] : []), websApp];
  const architectureFile = apps[0]?.architecture;
  if (!/^[a-z0-9-]+\.json$/.test(architectureFile ?? "") || apps.some(app => app.architecture !== architectureFile)) throw new Error("Catalog must link one architecture file");
  const architecture = complete ? architectureModel(await readContent(`content/${architectureFile}`), [...apps,issuesApp,websApp], site) : null;
  if (architecture && !site.issuesEnabled) {
    architecture.apps = architecture.apps.filter(app => app.id !== "issues");
    architecture.nodes = architecture.nodes.filter(node => !["issues","github"].includes(node.id));
    architecture.edges = architecture.edges.filter(edge => ![edge.from,edge.to].some(id => ["issues","github"].includes(id)));
  }
  const architectureSource = contentText(clientText(await readFile(join(root, "content/what-lives-where.md"), "utf8")));
  architectureText(architectureSource); // Validate the public text before altering dist.

  await rm(outDir, { recursive: true, force: true });
  await cp(join(root, "public"), outDir, { recursive: true });
  // The installation's own files (logo, tab icons, recordings) go on top of the product's. The recordings do not change with
  // the company: the portal goes on serving the ones of the first build.
  if (existsSync(installationPublic)) await cp(installationPublic, outDir, { recursive: true, filter: source => !source.endsWith(CHANGED ? ".mp4" : "-sin-musica.mp4") && !NAMED_POSTER.test(source) });
  // The logo that the company changed by itself: at its own address, and at the one that the sign-in of the accounts asks for.
  if (CHANGED?.logo) {
    await mkdir(join(outDir, "brand/company"), { recursive: true });
    for (const path of [installation(site).logo, "/brand/logo.svg"]) await writeFile(join(outDir, path), CHANGED.logo);
  }
  // <video>.oiksys.webp is published as <video>.webp, and the one of the earlier name is not.
  const videoDir = join(installationPublic, "guias/video");
  for (const file of existsSync(videoDir) ? await readdir(videoDir) : []) {
    const [, video, own] = NAMED_POSTER.exec(file) ?? [];
    if (own === "oiksys") await cp(join(videoDir, file), join(outDir, "guias/video", `${video}.webp`));
  }
  // The browser gets the noun and the name of the company written in the file that uses them.
  const words = (await readFile(join(root, "public/_frame/v1/client-words.js"), "utf8")).replace('import { CLIENT_NOUN, companyText } from "../../../src/installation.mjs";',
    () => `const CLIENT_NOUN = ${JSON.stringify(CLIENT_NOUN)};\nconst companyText = (text) => text.replaceAll("{" + "company}", ${JSON.stringify(COMPANY)}).replaceAll("{" + "COMPANY}", ${JSON.stringify(COMPANY.toUpperCase())});`);
  const ours = await readFile(join(root, "public/manifest.webmanifest"), "utf8");
  // The portal's scripts write the names with markers. They are put in place before the versions are added.
  for (const file of await readdir(outDir, { recursive: true })) {
    if (!/\.(?:js|json|webmanifest)$/.test(file)) continue;
    const before = await readFile(join(outDir, file), "utf8");
    let source = before;
    // The browser and the BFF validate the same proposals. Ship only the two public lists to the browser.
    if (file === "profile-model.js") source = source.replace('import { PROFILE_OPTIONS } from "../src/installation-roles.mjs";',
      () => `const PROFILE_OPTIONS = ${JSON.stringify(PROFILE_OPTIONS)};`);
    if (file === "_frame/v1/client-words.js") { await writeFile(join(outDir, file), words); continue; }
    // A script outside the frame marks its texts with the company's word, and the page of a module asks marca.js for it.
    if (file.endsWith(".js")) source = source.replace(/("[^"\\]*")\/\*installation\.clientNoun(?: ("[^"\\]*"))?\*\//g, (_, text, person) => (person ? invited(text, person) : JSON.stringify(clientText(JSON.parse(text)))));
    if (file === "_shell/v1/marca.js" && CLIENT_NOUN) source += `(() => {\n${words.replaceAll("export ", "")}window.oiksysWords = { clientText, phrase, agree, invited };\n})();\n`;
    // The one an installation brings is its own, and stays as it is.
    if (file === "manifest.webmanifest" && source === ours) { const manifest = JSON.parse(source); source = JSON.stringify({ ...manifest, description: clientText(manifest.description) }, null, 2); }
    // The installation's addresses too, from the same site.json.
    const own = file.endsWith(".js") ? installationScript(source) : source;
    // A catalogue puts the word in its texts in the browser, and the name of the company after it.
    const later = CLIENT_NOUN && /from "\.\/client-words\.js"/.test(own);
    if (/\{(?:marca|MARCA|company|COMPANY)\}/.test(own)) await writeFile(join(outDir, file), (later ? withProduct : withNames)(own));
    else if (own !== before) await writeFile(join(outDir, file), own);
  }
  if (!SERVICES.plane) {
    // Without Plane, the company's own name for the icon of a phone, and Inicio as the page it opens.
    const path = join(outDir, "manifest.webmanifest"), manifest = JSON.parse(await readFile(path, "utf8")), { name } = site.installation;
    await writeFile(path, JSON.stringify({ ...manifest, start_url: "./next/", short_name: name, description: name }));
  }
  await writeFile(join(outDir, "roles.json"), publicRoles(BASE_MATRIX));
  await writeFile(join(outDir, BUILT_NOUN), JSON.stringify(CLIENT_NOUN));
  await mkdir(join(outDir, "guias"), { recursive: true });
  await writeFile(join(outDir, "guias/videos.json"), JSON.stringify(videosManifest(guides)));
  // Every guide of the page by its title, recorded or not: what the search box finds.
  await writeFile(join(outDir, "guias/titles.json"), JSON.stringify(guideTitles(guides)));

  const common = { site, lockup: frameBrand };
  // The pages of any installation, and those that need a service or the whole set.
  const pages = {
    "403.html": accessDeniedPage(common),
    "404.html": notFoundPage(common),
    "next/entrada/index.html": entryPage({ ...common, mark: frameMark, company: frameCompany, ownOnly: !SERVICES.plane }),
    "next/index.html": homePage({ ...common, ...(complete ? {} : { guide: null }) }),
    "next/todo/index.html": allPage(common),
    "_frame/v1/tool.html": toolPage(common), // half a page: the BFF puts the tool in it
    "_frame/v1/module.html": moduleFrame(common), // the frame around a page of a module: mount.js puts that page in it
    // Not an address: the BFF serves it to a guest at whatever page they ask for.
    "next/invitado/index.html": guestPage({ ...common, guides }),
    "next/clientes/index.html": clientsPage(common),
    "next/herramientas/index.html": toolsPage(common),
    "next/guias/index.html": helpPage({ ...common, news, apps: complete ? [...apps, websApp] : [], guides: complete ? guides : null, connections: complete ? connectionsText({ model: architecture, text: architectureSource }) : "" }),
    "next/perfil/index.html": profilePage({ ...common, matrix, plugins, local: !SERVICES.plane, guides: complete }),
    ...(complete || matrix.sections.some((section) => section.id === "webs") ? { "next/webs/index.html": websPage(common) } : {}),
    ...(SERVICES.plane ? {
      "next/planificador/index.html": plannerPage(common),
      "next/bandeja/index.html": trayPage(common),
      "next/estudio/index.html": departmentPage({ ...common, section: "studio" }),
      "next/paid-media/index.html": departmentPage({ ...common, section: "paid" }),
      "next/resultados/index.html": resultsPage(common),
      "next/conectar/plane/index.html": connectPlaneFramePage(common),
    } : {}),
    ...(SERVICES.correo ? { "next/conectar/correo/index.html": connectMailFramePage(common) } : {}),
    ...(complete ? {
      "next/guias/interfaz/index.html": interfaceGuidePage({ ...common, matrix }),
      "next/guias/primer-dia/index.html": firstDayGuidePage({ ...common, matrix }),
      "next/aplicaciones/index.html": appsPage({ ...common, apps: [...apps, ...extra], guides }),
      "next/conexiones/index.html": connectionsPage({ ...common, model: architecture, text: architectureSource }),
      "next/conectar/index.html": connectHubPage(common),
      "next/conectar/clickup/index.html": connectClickupFramePage(common),
    } : {}),
  };
  if (matrix.sections.some(section => section.id === "administration")) pages["equipo/index.html"] = adminPage({ ...common, matrix });
  // The sheet of each application and the written guides (src/render-frame-sheets.mjs), one for each of pages.js.
  const sheets = { "guia-webs": () => websGuidePage(common), "guia-movil": () => mobileGuidePage(common),
    ...Object.fromEntries([...apps, websApp].map((app) => [`app-${app.id}`, () => appSheetPage({ ...common, app, model: architecture, guides })])) };
  if (complete) for (const [key, address] of Object.entries(PAGES)) {
    if (!/^(app|guia)-/.test(key)) continue;
    if (!sheets[key]) throw new Error(`pages.js: ${key} has no sheet`);
    pages[`${address.slice(1)}index.html`] = sheets[key]();
  }
  for (const section of matrix.sections.filter(s => s.status === "module"))
    pages[`_shell/no-disponible/${section.id}/index.html`] = unavailablePage({ ...common, section });
  for (const id of Object.keys(IDENTITY_MODULES)) {
    if (INSTALLED.get(id)?.page === false) continue;
    const section = matrix.sections.find(s => s.status === "module" && s.href === `/${MODULE_PATHS[id] ?? id}/`) ?? { id, label: id === "issues" ? "Incidencias" : id };
    pages[`_shell/sin-acceso/${id}/index.html`] = forbiddenPage({ ...common, section });
    // What the BFF serves to a guest at that same address.
    pages[`next/invitado/sin-acceso/${id}/index.html`] = guestForbiddenPage({ ...common, section });
  }

  // The two stylesheets that the modules link besides the shell's (oiksys-shell.v1).
  for (const name of ["styles.css", "nexo-ui.css"]) assertCspSafeCss(await readFile(join(outDir, name), "utf8"), name);

  // The frame's modules import each other by relative path: each import carries the hash of what it loads,
  // leaves first, so a release never mixes two versions. The icons are one set (src/icons.mjs).
  const frameDir = join(outDir, "_frame/v1");
  await writeFile(join(frameDir, "icons.js"), `export default ${JSON.stringify(ICONS)};\nexport const APP_ICONS = ${JSON.stringify(APP_ICONS)};\n`);
  // What a page that links the shell needs to put the menu beside itself (bridge.js), with the visible name in place.
  await writeFile(join(frameDir, "frame.json"), withNames(JSON.stringify(frameManifest(common))));
  for (const [name, bytes] of await frameLibraries()) {
    await mkdir(dirname(join(frameDir, name)), { recursive: true });
    await writeFile(join(frameDir, name), bytes);
  }
  // pre.js runs before the first paint on every page, also on pages the build does not render: the installation's
  // default theme travels with it, so a module's page does not flash the other theme.
  // Without a theme of the company there is only one to choose, also for a browser that kept the other.
  const pre = await readFile(join(frameDir, "pre.js"), "utf8");
  await writeFile(join(frameDir, "pre.js"), `document.documentElement.dataset.okThemeDefault ||= ${JSON.stringify(installation(site).theme)};\n${COMPANY_THEME ? pre : pre.replace('["oiksys", "company"]', '["oiksys"]')}`);
  for (const css of ["tokens.css", "frame.css", "entry.css", "guest.css", "webs.css", "bridge.css", "work.css", "admin.css", "company.css", "help.css", "profile.css"]) assertCspSafeCss(await readFile(join(frameDir, css), "utf8"), `_frame/v1/${css}`);
  // The frame's own fonts are linked with the hash of their bytes, like its scripts and stylesheets, so the BFF
  // serves them as immutable (src/serve.mjs). Done before anything else reads tokens.css: the one stylesheet of the
  // bridge and the first paint of the v1 shell are made from it and carry the same addresses.
  // The installation's own theme ("company") is one more set of values, after the product's.
  let tokens = `${await readFile(join(frameDir, "tokens.css"), "utf8")}\n${COMPANY_THEME ? await readFile(installationFile("theme.css"), "utf8") : ""}`;
  assertCspSafeCss(tokens, "theme.css");
  for (const font of new Set([...tokens.matchAll(/url\("fonts\/([^"?/]+\.woff2)"\)/g)].map(([, name]) => name)))
    tokens = tokens.replaceAll(`url("fonts/${font}")`, `url("fonts/${font}?v=${await hashOf(join(frameDir, "fonts", font))}")`);
  await writeFile(join(frameDir, "tokens.css"), tokens);
  // The bridge runs on every module page of the team, so it is kept light: pre.js as a
  // function the bridge calls when it puts the rail (a module the browser keeps, not a script asked on every page)
  // and one stylesheet (fonts are named relative to this folder in all three).
  await writeFile(join(frameDir, "pre-run.js"), `export function pre() {\n${await readFile(join(frameDir, "pre.js"), "utf8")}\n}\n`);
  await writeFile(join(frameDir, "bridge.all.css"), (await Promise.all(["tokens.css", "frame.css", "bridge.css"].map((css) => readFile(join(frameDir, css), "utf8")))).join("\n"));
  // A module page that links the shell is born with the frame's look: the served shell.css and pre.js get the frame's tokens, the mapping and the frame's own pre.js, all keyed on the
  // mark (src/frame-first-paint.mjs). Without the mark both files behave as their sources.
  const shellDir = join(outDir, "_shell/v1"), mapping = await readFile(join(root, "src/frame-first-paint.css"), "utf8");
  assertCspSafeCss(mapping, "src/frame-first-paint.css");
  await writeFile(join(shellDir, "shell.css"), (await readFile(join(shellDir, "shell.css"), "utf8")) + firstPaintCss(await readFile(join(frameDir, "tokens.css"), "utf8"), mapping));
  await writeFile(join(shellDir, "pre.js"), (await readFile(join(shellDir, "pre.js"), "utf8")) + firstPaintPre(await readFile(join(frameDir, "pre.js"), "utf8")));
  const versions = Object.fromEntries(await versionFrameAssets(outDir, VERSIONED));
  for (const path of VERSIONED) versions[path] ??= await hashOf(join(outDir, path));
  for (const [path, html] of Object.entries(pages)) {
    const file = join(outDir, path);
    await mkdir(dirname(file), { recursive: true });
    // A frame page names every module its entry script will import, with the address the import itself carries.
    const document = await withPreloads(versionAssets(withNames(html), versions), outDir);
    assertCspSafeHtml(document, path);
    await writeFile(file, document);
  }
  return { outDir, pages: Object.keys(pages), example: Boolean(news.example) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await rm(join(root, "dist"), { recursive: true, force: true }); // Also the second output that versions before wrote.
  const { outDir, pages, example } = await build();
  console.log(`${pages.length} pages in ${outDir}${example ? " (example news)" : ""}`);
}
