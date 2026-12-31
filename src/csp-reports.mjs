import { MODULE_PAGES } from "./modules.mjs";
import { isIP } from "node:net";
import { OAuthError } from "./oauth-client.mjs";
import PAGES from "../public/_frame/v1/pages.js";
import { INSTALLATION } from "./installation.mjs";

// Reports are only kept from the installation's own pages: the shell and its login.
const SHELL_HOST = new URL(INSTALLATION.origin).hostname, IAM_HOST = new URL(INSTALLATION.login).hostname;

const DIRECTIVES = new Set("base-uri child-src connect-src default-src font-src form-action frame-ancestors frame-src img-src manifest-src media-src object-src script-src script-src-elem script-src-attr style-src style-src-elem style-src-attr worker-src upgrade-insecure-requests require-trusted-types-for trusted-types".split(" "));
const KNOWN_PAGES = new Set(["aplicaciones", "guias", "noticias", "incidencias", "shell", "tu-proyecto", "auth", ...MODULE_PAGES]);

// The pages of the new frame (/next/…, public/_frame/v1/pages.js). A report from one of them is counted under that
// page, so the reports say which screen of the frame broke the policy; before, every one of them fell under «/[otra]/».
const FRAME_PAGES = Object.values(PAGES).filter(path => path !== PAGES.home).sort((a, b) => b.length - a.length);

// The pages of the tools, all of them as one. What one asks for can have in its address what whoever opened it reads, and a tool must
// not leave that to whoever administers. So of a tool only the rule that was broken is kept: no address, no page, no hour and no
// count, because the order and the number of the refusals can also be used to write.
const TOOLS = "/m/";

/**
 * The page a report is counted under, from the path of its document. Only known names: any other segment can be an
 * identifier or personal data (the page of one client, /next/clientes/<id>/, is counted under the list).
 */
export function reportPage(pathname) {
  const first = pathname.split("/")[1];
  if (first === "m") return TOOLS;
  if (first === "next") {
    const path = pathname.endsWith("/") ? pathname : pathname + "/";
    return path === PAGES.home ? PAGES.home : FRAME_PAGES.find(page => path.startsWith(page)) ?? "/next/[otra]/";
  }
  return KNOWN_PAGES.has(first) ? `/${first}/` : first ? "/[otra]/" : "/";
}

function normalise(body, modern, tool) {
  const directive = modern ? body?.effectiveDirective : body?.["effective-directive"] ?? body?.["violated-directive"];
  if (!DIRECTIVES.has(directive)) return null;
  const blocked = modern ? body?.blockedURL : body?.["blocked-uri"];
  const document = modern ? body?.documentURL : body?.["document-uri"];
  let page;
  try { page = new URL(document); } catch { return null; }
  const local = ["localhost", "127.0.0.1"].includes(page.hostname);
  if (!((page.protocol === "https:" && [SHELL_HOST, IAM_HOST].includes(page.hostname)) || (page.protocol === "http:" && local))) return null;
  const doc = page.hostname === IAM_HOST ? "iam" : "shell";
  // Only names of known paths: an arbitrary segment may be an identifier or personal data.
  const path = doc === "iam" ? "/" : tool ? TOOLS : reportPage(page.pathname);
  if (path === TOOLS) return { directiva: directive, origen_bloqueado: null, pagina: page.origin + path, documento: doc };
  let origin = null;
  if (["inline", "eval", "wasm-eval", "data", "blob", "self"].includes(blocked)) origin = blocked;
  else try {
    const u = new URL(blocked);
    if (["http:", "https:"].includes(u.protocol) && u.hostname.length <= 253 && !isIP(u.hostname.replace(/^\[|\]$/g, ""))) origin = u.origin;
  } catch { /* Some browsers only report a scheme. */ }
  return { directiva: directive, origen_bloqueado: origin, pagina: page.origin + path, documento: doc };
}

// After a refusal nothing more is read or drained: it stops listening, asks to close the connection and the socket is
// destroyed when the answer is sent. So an endless body costs the BFF no work after the 413, 415 or 429.
function cutOff(req, res, error) {
  req.removeAllListeners("data");
  req.pause();
  if (res) {
    if (!res.headersSent) res.setHeader("Connection", "close");
    res.once("finish", () => req.destroy());
    res.once("close", () => req.destroy());
  } else req.destroy();
  return error;
}

export function cspCollector(now = Date.now) {
  let start = now(), count = 0;
  const aggregated = new Map(), recent = [];
  return {
    /** `tool`: it came to the address that only the policy of a tool says. The page that the report names is not enough, because in
     * Chromium a page in the frame can change its own address to that of any other (measured in 151, `history.replaceState`). */
    async receive(req, res, { tool = false } = {}) {
      const time = now();
      if (time < start || time - start >= 60_000) { start = time; count = 0; }
      if (++count > 120) throw cutOff(req, res, new OAuthError(429, "rate_limited"));
      const type = (req.headers["content-type"] ?? "").split(";", 1)[0].trim().toLowerCase();
      if (!["application/csp-report", "application/reports+json"].includes(type)) throw cutOff(req, res, new OAuthError(415, "unsupported_media_type"));
      const declared = Number(req.headers["content-length"]);
      if (declared > 16384) throw cutOff(req, res, new OAuthError(413, "body_too_large"));
      const chunks = []; let size = 0;
      const bytes = await new Promise((resolve, reject) => {
        req.on("data", chunk => {
          size += chunk.length;
          if (size > 16384) { chunks.length = 0; reject(cutOff(req, res, new OAuthError(413, "body_too_large"))); }
          else chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
        req.on("aborted", () => reject(new OAuthError(400, "invalid_request")));
      });
      let value; try { value = JSON.parse(bytes.toString("utf8")); } catch { throw new OAuthError(400, "invalid_json"); }
      // Safari sends one report in the modern form under the older type, so there the form is told by its content.
      const list = type === "application/reports+json", modern = list || value?.type === "csp-violation";
      const reports = list ? (Array.isArray(value) ? value.filter(v => v?.type === "csp-violation").map(v => v.body) : []) : [modern ? value.body : value?.["csp-report"]];
      const items = reports.map(v => normalise(v, modern, tool));
      if (!items.length || items.some(v => !v)) throw new OAuthError(400, "invalid_report");
      for (const item of items) {
        const key = JSON.stringify(item);
        if (!aggregated.has(key) && aggregated.size >= 100) aggregated.delete(aggregated.keys().next().value);
        if (item.pagina.endsWith(TOOLS)) { if (!aggregated.has(key)) aggregated.set(key, null); continue; }
        const previous = aggregated.get(key) ?? 0;
        aggregated.delete(key); aggregated.set(key, previous + 1);
        recent.push({ ...item, recibido: new Date(time).toISOString() });
        if (recent.length > 100) recent.shift();
      }
    },
    read() { return { schema_version: "oiksys.csp-informes.v1", agregados: [...aggregated].map(([key, total]) => ({ ...JSON.parse(key), total })), recientes: [...recent].reverse() }; }
  };
}
