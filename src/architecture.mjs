import { resolveUrl } from "./render.mjs";

const methods = new Set(["API", "OAuth", "MCP", "sync"]);
const privateAddress = /\b(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2}|127(?:\.\d{1,3}){3}|localhost)\b|\[::1\]|:\d{2,5}\b/i;
const secret = /\bBearer\s+[\w.-]+|\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{12,}|-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:access_token|refresh_token|client_secret|password|token|api[_-]?key)["']?\s*[=:]\s*["']?\S+|\b[A-Za-z0-9_-]{40,}\b/i;

function architectureStrings(value) {
  if (value == null) return "";
  if (typeof value !== "object") return String(value);
  return Object.entries(value).map(([key,item])=>`${key}: ${architectureStrings(item)}`).join("\n");
}

export function assertPublicArchitecture(value) {
  const text = architectureStrings(value);
  if (privateAddress.test(text) || secret.test(text)) throw new Error("Architecture must contain public information only");
}

function publicUrl(value, origin) {
  const url = new URL(value, origin);
  assertPublicArchitecture(url.href);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search) throw new Error("Architecture requires public HTTPS URLs");
  return url.href;
}

// Names, descriptions and entry links stay in the existing catalog; this file adds architecture.
export function architectureModel(data, catalog, site) {
  assertPublicArchitecture(data);
  if (!data.intro || !Array.isArray(data.apps)) throw new Error("Invalid architecture center");
  const origin = publicUrl(data.url), ids = new Set(data.apps.map(a => a.id));
  if (ids.size !== data.apps.length || data.apps.length !== catalog.length || catalog.some(a => !ids.has(a.id))) throw new Error("Every catalog app needs exactly one architecture entry");
  const apps = data.apps.map(entry => {
    const app = catalog.find(a => a.id === entry.id);
    if (!/^[a-z][a-z0-9-]*$/.test(entry.id) || !app || !entry.connection_text
      || !Array.isArray(entry.data_sources) || !entry.data_sources.length || entry.data_sources.some(s => typeof s !== "string" || !s.trim())
      || !Array.isArray(entry.connections) || !entry.connections.length || entry.connections.some(m => !methods.has(m))) throw new Error("Invalid app architecture");
    return { ...app, ...entry, name:entry.connector_name ? `${entry.connector_name} (MCP)` : app.name,
      public_url: publicUrl(resolveUrl(entry.public_url ?? app.url, site), origin) };
  });
  const validId = value => typeof value === "string" && /^[a-z][a-z0-9-]*$/.test(value);
  const { layers, nodes, edges } = data;
  if (!Array.isArray(layers) || layers.length !== 4 || layers.some(l => !validId(l.id) || !l.name)
    || new Set(layers.map(l => l.id)).size !== layers.length || !Array.isArray(nodes) || !Array.isArray(edges) || !edges.length) throw new Error("Invalid architecture layers");
  const nodeIds = new Set(nodes.map(n => n.id));
  if (nodeIds.size !== nodes.length || nodes.some(n => !validId(n.id) || !n.name || !n.sub || !layers.some(l => l.id === n.layer)
    || !Number.isFinite(n.row) || n.row < 0 || n.row > 50 || (n.app && !ids.has(n.app))
    || (n.parent && (n.parent !== "plane" || n.layer !== "motor" || n.id === "plane")))) throw new Error("Invalid architecture nodes");
  if (!nodes.some(n => n.id === "plane" && n.layer === "motor") || apps.some(a => nodes.filter(n => n.app === a.id).length !== 1)) throw new Error("Every app needs exactly one node");
  const edgeIds = new Set();
  for (const edge of edges) {
    const key = `${edge.from}:${edge.to}:${edge.type}`;
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to) || edge.from === edge.to || edgeIds.has(key)
      || !(methods.has(edge.type) || edge.type === "web") || typeof edge.label !== "string" || !edge.label.trim()) throw new Error("Invalid architecture edge");
    edgeIds.add(key);
  }
  const model = { intro:data.intro, url:origin, apps, layers, edges,
    nodes:nodes.map(n => ({...n, what:n.what ?? apps.find(a => a.id === n.app)?.what,
      target:n.app ? `app-${n.app}` : `component-${n.id}`})) };
  if (model.nodes.some(n => !n.what)) throw new Error("Every node needs a description");
  assertPublicArchitecture(model);
  return model;
}
