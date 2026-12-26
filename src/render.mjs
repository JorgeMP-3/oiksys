// What every renderer shares: escaping, the addresses of the installation, the safe Markdown of the release notes and
// the order of what is listed. Pure functions, no I/O.

import T from "./es.mjs";
export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Resolves {planeUrl}, {vaultUrl}, {mcpUrl}, {correoUrl} and {workspace}. With no slug of the workspace, the deep links
// of Plane fall back to the root of Plane.
export function resolveUrl(template, site) {
  if (template.includes("{workspace}") && !site.workspaceSlug) return site.planeUrl;
  return template
    .replaceAll("{planeUrl}", site.planeUrl)
    .replaceAll("{vaultUrl}", site.vaultUrl)
    .replaceAll("{mcpUrl}", site.mcpUrl)
    .replaceAll("{correoUrl}", site.correoUrl)
    .replaceAll("{workspace}", encodeURIComponent(site.workspaceSlug ?? ""));
}

// The domain shown on the card: what the person recognizes in the browser's bar.
export function hostOf(url) {
  return /^https?:\/\//.test(url) ? new URL(url).host : "";
}

// A minimal and safe Markdown for the release notes: everything is escaped first and only paragraphs, lists, titles,
// `code`, **bold** and http(s) links are rebuilt. A loose https address in the text (already escaped) is a link too: up
// to the first space or quote, without the punctuation that ends the sentence. Inside `code` or a written link it is
// not touched.
const BARE = "https:\\/\\/(?:(?!&(?:quot|#39|lt|gt);)[^\\s<>])+";
const INLINE = new RegExp("`([^`]+)`|\\[([^\\]]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)|" + BARE, "g");
export function renderMarkdown(source) {
  const inline = (text) =>
    esc(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(INLINE, (found, code, label, href) => {
        if (code !== undefined) return `<code>${code}</code>`;
        if (label !== undefined) return `<a href="${href}" rel="noopener">${label}</a>`;
        const [, address, after] = /^(.*?)([.,;:!?)]*)$/.exec(found);
        return `<a href="${address}" rel="noopener">${address}</a>${after}`;
      });

  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join(" ")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<ul>${list.map((li) => `<li>${inline(li)}</li>`).join("")}</ul>`);
    list = null;
  };

  for (const raw of String(source ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    const item = line.match(/^[-*]\s+(.*)$/);
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (item) {
      flushPara();
      (list ??= []).push(item[1]);
    } else if (heading) {
      flushPara();
      flushList();
      out.push(`<h4>${inline(heading[1])}</h4>`);
    } else if (line === "") {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return out.join("\n");
}

export function sortNews(items) {
  return [...items].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// Groups of the applications: they say where each app lives.
export const GROUPS = [
  { id: "plane", title: T.appGroups.inside.title, text: T.appGroups.inside.text },
  { id: "ia", title: T.appGroups.assistant.title, text: T.appGroups.assistant.text },
  { id: "equipo", title: T.appGroups.team.title, text: T.appGroups.team.text },
];
