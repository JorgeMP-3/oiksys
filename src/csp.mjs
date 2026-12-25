import { INSTALLATION } from "./installation.mjs";

// The only frame a page may carry is a preview on the installation's own Vista host.
const PREVIEW = INSTALLATION.vista && new RegExp(`^${INSTALLATION.vista.replace(/[.]/g, "\\.")}/[a-z0-9][a-z0-9-]{0,62}/[a-z0-9][a-z0-9-]{0,79}/$`);

// Build guard for documents served in Plane's origin. Navigation links may leave
// the portal; executable content and loaded resources must remain local.
function localResource(value, { image = false } = {}) {
  const decoded = value.replace(/&#(?:x([\da-f]+)|(\d+));?/gi, (_, hex, dec) => String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)))
    .replace(/&colon;/gi, ":").replace(/[\u0000-\u0020\u007f]/g, "");
  if (image && /^data:image\//i.test(decoded)) return true;
  return !decoded.startsWith("//") && !decoded.includes("\\") && !/^[a-z][a-z\d+.-]*:/i.test(decoded);
}

export function assertCspSafeHtml(html, label = "HTML") {
  const fail = (reason) => { throw new Error(`${label}: ${reason}`); };
  for (const tag of html.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<([a-z][\w:-]*)\b([^>]*?)>/gi)) {
    const name = tag[1].toLowerCase();
    const attrs = new Map();
    for (const attr of tag[2].matchAll(/([^\s=/'"<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      attrs.set(attr[1].toLowerCase(), attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    if (name === "style" || attrs.has("style") || [...attrs.keys()].some((key) => /^on/i.test(key))) fail("inline style or event handler");
    if (name === "iframe" && (attrs.has("srcdoc") || !PREVIEW?.test(attrs.get("src") ?? ""))) fail("unsupported iframe source");
    if (["base", "object", "embed"].includes(name)) fail(`unsupported element ${name}`);
    if (name === "script" && !attrs.get("src")) fail("inline script");
    if (attrs.has("srcset")) fail("srcset needs explicit CSP review");
    const resources = ["src", "poster", "xlink:href"];
    if (["link", "use", "image"].includes(name)) resources.push("href");
    for (const key of resources) {
      if (attrs.has(key) && !(name === "iframe" && key === "src") && !localResource(attrs.get(key), { image: ["img", "image"].includes(name) })) fail(`external resource ${name}[${key}]`);
    }
    if (name === "form" && attrs.has("action") && !localResource(attrs.get("action"))) fail("external form action");
    if (name === "a" && attrs.has("href") && /^(?:javascript|data|vbscript):/i.test(attrs.get("href").replace(/[\s\u0000-\u001f]/g, ""))) fail("executable navigation URL");
  }
  for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) if (script[1].trim()) fail("inline script body");
}

export function assertCspSafeCss(css, label = "CSS") {
  const urls = [...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)].map((m) => m[1] ?? m[2] ?? m[3]);
  urls.push(...[...css.matchAll(/@import\s+["']([^"']+)["']/gi)].map((m) => m[1]));
  for (const url of urls) if (!localResource(url.trim(), { image: true })) throw new Error(`${label}: external CSS resource`);
}
