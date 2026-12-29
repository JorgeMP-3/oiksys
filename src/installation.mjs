// The public addresses of this installation: the core does not hard-code the company that runs
// it. They come from the same settings the frame reads, site.json ("installation", plus "workspaceSlug" and
// "mcpUrl"), which the build and the BFF image both carry. Each value is checked once, at start: an address that is
// not an exact https origin stops the BFF instead of falling back to another one, and nothing here is ever taken from
// a request. Issuers and callbacks are compared by exact match wherever they are used.
import { hashOfBytes } from "./asset-hash.mjs";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nameProblem } from "../public/_frame/v1/company-model.js";

// The login's providers are OikSys's own (deploy/server/iam/configure.py): only the login's address is the installation's.
const LOGIN_APP = "/application/o/oiksys-app/", LOGIN_PLANE = "/application/o/oiksys-plane/";
// Where a person adds or removes their second factor by themselves. An accounts service without that page says
// `"secondFactor": false`, and nothing offers it.
const SECOND_FACTOR = "/if/flow/oiksys-segundo-factor/";

function httpsOrigin(value, name) {
  let url = null;
  try { url = new URL(value); } catch { /* invalid below */ }
  // A plain host name, in lower case: no wildcard or any other character the URL parser lets through in a host.
  if (typeof value !== "string" || !url || url.protocol !== "https:" || url.origin !== value
      || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(url.hostname))
    throw new Error(`Invalid installation ${name}: an https origin, with no path or trailing slash`);
  return value;
}

export function installationAddresses(site) {
  const settings = site?.installation ?? {};
  const origin = httpsOrigin(settings.origin, "origin"), login = httpsOrigin(settings.login, "login");
  if (![undefined, true, false].includes(settings.secondFactor)) throw new Error("Invalid installation secondFactor: true or false");
  // Absence is explicit in the file. Empty, null or malformed addresses are configuration errors.
  const optional = (object, key) => Object.hasOwn(object, key) ? httpsOrigin(object[key], key) : null;
  const plane = optional(settings, "plane");
  // Vista serves the Webs previews on its own host; the mail connector is where each person prepares their mailbox.
  const vista = plane ? httpsOrigin(settings.vista, "vista") : optional(settings, "vista"), mail = optional(site, "correoUrl");
  // The password manager the guides send people to.
  const vault = optional(site, "vaultUrl");
  // The MCP's address keeps its path (/mcp); the URL itself is checked before its origin is taken, so a blob: URL or one
  // with a user, query or fragment stops the start instead of being normalized into an origin.
  let mcp = null;
  if (plane || Object.hasOwn(site, "mcpUrl")) {
    let url = null;
    try { url = new URL(site.mcpUrl); } catch { /* invalid below */ }
    if (typeof site.mcpUrl !== "string" || !url || url.protocol !== "https:" || url.href !== site.mcpUrl
        || url.username || url.password || url.search || url.hash) throw new Error("Invalid installation mcpUrl");
    mcp = httpsOrigin(url.origin, "mcpUrl");
  }
  const workspace = plane ? site?.workspaceSlug : null;
  if (plane && (typeof workspace !== "string" || !/^[\w-]+$/.test(workspace))) throw new Error("Invalid installation workspaceSlug");
  return Object.freeze({
    origin, host: new URL(origin).host,
    // The BFF's own login callback and the issuer of the identity it signs for the modules: the installation itself.
    oidcCallback: origin + "/auth/oidc/callback", identityIssuer: origin,
    login, loginIssuer: login + LOGIN_APP, planeLoginIssuer: login + LOGIN_PLANE, secondFactor: settings.secondFactor === false ? null : login + SECOND_FACTOR,
    plane, workspace, mcp, vista, vistaHost: vista && new URL(vista).host, correo: mail, vault,
  });
}

// The time zone in which the day of the company begins and ends. A zone that does not exist stops the build and the
// portal here, by its name, and not later with an error that does not say where it was written.
export function installationTimeZone(site) {
  const settings = site?.installation ?? {}, zone = settings.timeZone;
  if (!Object.hasOwn(settings, "timeZone")) return "Europe/Madrid";
  try {
    if (typeof zone === "string" && new Intl.DateTimeFormat("en", { timeZone: zone })) return zone;
  } catch { /* invalid below */ }
  throw new Error(`Invalid installation timeZone in site.json: ${JSON.stringify(zone)}. `
    + "Use the name of a zone, such as Europe/Madrid, Atlantic/Canary or America/Mexico_City");
}

/** The address of a logo that was changed: it goes with its content, so that nobody keeps the one of before. */
export const logoAddress = svg => `/brand/company/${hashOfBytes(svg)}.svg`;

// Everything that belongs to the company lives in one directory (deploy/example/README.md). Without
// OIKSYS_INSTALLATION_DIR it is the invented company of the repository.
export const INSTALLATION_DIR = process.env.OIKSYS_INSTALLATION_DIR ? resolve(process.env.OIKSYS_INSTALLATION_DIR)
  : fileURLToPath(new URL("../deploy/example", import.meta.url));
export const installationFile = name => join(INSTALLATION_DIR, name);
export const SITE = JSON.parse(readFileSync(installationFile("site.json"), "utf8"));
// The company as its people changed it (src/company-pages.mjs), for the build that writes its pages again: name, clientNoun
// and the text of the logo. What it does not say stays as in site.json.
export const CHANGED = process.env.OIKSYS_COMPANY_FILE ? JSON.parse(readFileSync(process.env.OIKSYS_COMPANY_FILE, "utf8")) : null;
if (CHANGED) {
  const { name, clientNoun, logo } = CHANGED;
  Object.assign(SITE.installation, { name, clientNoun: clientNoun ?? undefined, ...(logo ? { logo: logoAddress(logo) } : {}) });
}
// Plain Spanish nouns, with their own plural (it is not always singular + s).
export function clientNoun(value) {
  if (value === undefined) return null;
  const noun = part => typeof part === "string" && part.length <= 40 && /^\p{Ll}+(?:[ -]\p{Ll}+)*$/u.test(part);
  if (!noun(value?.singular) || !noun(value?.plural) || !["m", "f"].includes(value?.gender))
    throw new Error("Invalid installation.clientNoun: singular, plural and gender (m or f) required");
  return Object.freeze({ singular: value.singular, plural: value.plural, gender: value.gender });
}
export const CLIENT_NOUN = clientNoun(SITE.installation?.clientNoun);
// The pages have the noun written since they were built, and what the server puts in them says the same one: a noun changed
// in site.json waits for the next build, and until then the portal goes on whole with the one before.
export const BUILT_NOUN = "client-noun.json";
export function builtNoun(dist) {
  const path = join(dist, BUILT_NOUN);
  return existsSync(path) ? clientNoun(JSON.parse(readFileSync(path, "utf8")) ?? undefined) : null;
}
// Whether there is any news to read (news.json, written by src/news.mjs). Samples are not news, and without the file there is none.
export const NEWS = (() => { try { const { example, items } = JSON.parse(readFileSync(installationFile("news.json"), "utf8")); return example !== true && items.length > 0; } catch { return false; } })();
// The colours and type of the company are optional: an installation that says nothing of them has the look of OikSys.
export const COMPANY_THEME = existsSync(installationFile("theme.css"));
if (SITE.installation?.theme === "company" && !COMPANY_THEME) throw new Error('Invalid installation theme: "company" needs its theme.css');
export const INSTALLATION = installationAddresses(SITE);
export const TIME_ZONE = installationTimeZone(SITE);
export const SERVICES = Object.freeze({ plane: !!INSTALLATION.plane, correo: !!INSTALLATION.correo, vault: !!INSTALLATION.vault });

// The company's name in the texts of the pages: {company}, or {COMPANY} in capitals. It goes into HTML, JSON and
// scripts as it is, so only plain names are accepted.
export const COMPANY = SITE.installation.name;
if (typeof COMPANY !== "string" || nameProblem(COMPANY)) throw new Error("Invalid installation name");
export const companyText = text => text.replaceAll("{company}", COMPANY).replaceAll("{COMPANY}", COMPANY.toUpperCase());

// The browser scripts of public/ are not rendered: each declares an address once, as a literal followed by the
// setting it comes from, and the build writes this installation's value in its place (src/build.mjs). The source
// keeps the value of the example company, so a script also works without the build.
const SCRIPT_ADDRESS = /"[^"\\]*"\/\*installation\.(\w+)\*\//g;
const SCRIPT_KEYS = ["origin", "login", "plane", "vista", "correo", "mcp"];
export function installationScript(source, addresses = INSTALLATION) {
  return source.replace(SCRIPT_ADDRESS, (_, key) => {
    if (!SCRIPT_KEYS.includes(key)) throw new Error("Unknown installation address in a script: " + key);
    return `${JSON.stringify(addresses[key])}/*installation.${key}*/`;
  });
}

// The words of content/ (guides, application sheets, Webs) name an address as {installation.<key>} (its https origin)
// or {installation.<key>.host} (what a person types or sees in the address bar). The build reads every content file
// through this, so the prose keeps reading naturally and still names this installation's own hosts.
const TEXT_ADDRESS = /\{installation\.(\w+)(\.host)?\}/g;
const TEXT_KEYS = [...SCRIPT_KEYS, "vault", "workspace"];
export function installationText(text, addresses = INSTALLATION) {
  return text.replace(TEXT_ADDRESS, (_, key, host) => {
    if (!TEXT_KEYS.includes(key)) throw new Error("Unknown installation address in content: " + key);
    if (addresses[key] === null) return "";
    return host ? new URL(addresses[key]).host : addresses[key];
  });
}
