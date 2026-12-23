// Vista /movil/ (#144): la entrada de la app instalada. Avisos y notificaciones salen de las secciones
// del BFF (nexo-avisos.v1, nexo-notificaciones.v1); el resumen de un cliente, de Anuncios
// (oiksys-ads.v1). Solo lectura: nada se guarda en el navegador salvo el tema que ya elegiste.
import { dayGroup, displayDate, displayRelativeDate } from "./display-dates.js";
import { dinero } from "./dinero.js";
const PLANE = "https://plane.oiksys.example"/*installation.plane*/; // Written by the build from content/site.json.

const base = new URL("./", import.meta.url), root = document.querySelector("[data-movil]");
const $ = (s, from = root) => from.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const ADS = new URL("/api/anuncios/v1/", location.origin); // /api/ y /auth/ siempre en el origen, como el resto del portal.
let session;

try { const theme = localStorage.getItem("theme"); if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme; } catch {}
// La app instalada abre /movil/?pwa=1. En una pantalla ancha, la de escritorio es la completa.
if (new URLSearchParams(location.search).has("pwa") && matchMedia("(min-width: 961px)").matches) location.replace(base.href);
if ("serviceWorker" in navigator) navigator.serviceWorker.register(new URL("sw.js", base), { scope: base.pathname }).catch(() => {});

class Unauthenticated extends Error {}
async function get(url) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (response.status === 401) throw new Unauthenticated();
  if (!response.ok || !/^application\/json\b/.test(response.headers.get("content-type") ?? "")) {
    const error = new Error("request_failed"); error.status = response.status; throw error;
  }
  return response.json();
}

// --- Pestañas: #avisos y #cliente. El cliente se lee la primera vez que se abre. -----------------
function showTab() {
  const tab = location.hash === "#cliente" ? "cliente" : "avisos";
  for (const view of $$("[data-tab-view]")) view.hidden = view.dataset.tabView !== tab;
  for (const link of $$("[data-tab]")) if (link.dataset.tab === tab) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  if (tab === "cliente" && session && !clients) loadClients();
}
addEventListener("hashchange", () => { showTab(); scrollTo(0, 0); });

// --- Avisos: los mismos contadores que el Inicio. El BFF ya quita los que tu rol no ve. ---------
const noun = (n, one, many) => n === 1 ? one : many;
const NOTICES = [["inbox", "conversación por clasificar", "conversaciones por clasificar", "En Plane, Recepción", "plane", "#por-clasificar", false],
  ["to_review", "pieza en revisión", "piezas en revisión", "En Estudio", "plane", "#studio", false],
  ["alerts", "alerta de Jev", "alertas de Jev", "En Paid Media", "analysis", "#paid", true],
  ["offer_alerts", "oferta con anuncios activos", "ofertas con anuncios activos", "En Paid Media", "analysis", "#paid", true],
  ["ready_to_publish", "pieza lista para publicar", "piezas listas para publicar", "En Paid Media", "analysis", "#paid", false]];
function notices(value) {
  const list = $("[data-notice-list]"), tiles = [];
  for (const [key, one, many, where, icon, hash, hot] of NOTICES) {
    const c = value?.[key];
    if (!Number.isInteger(c?.count) || c.count < 1) continue;
    const li = el("li"), a = el("a", undefined, "nx-notice" + (hot ? " is-hot" : "")); a.href = new URL(hash, base).href;
    const img = el("img"); img.src = new URL(`brand/apps/${icon}.svg`, base).href; img.alt = ""; img.width = 16; img.height = 16;
    const place = el("span", undefined, "nx-notice-where"); place.append(img, where);
    a.append(el("span", c.count + (c.more ? "+" : ""), "nx-notice-num"), el("span", noun(c.count, one, many), "nx-notice-what"), place);
    li.append(a); tiles.push(li);
  }
  list.replaceChildren(...tiles);
  if (!tiles.length) list.replaceChildren(el("li", value ? "Sin avisos en tus departamentos." : "Los avisos no están disponibles ahora.", "nx-notice-none"));
  const badge = $("[data-tab-badge]");
  badge.hidden = !tiles.length; badge.replaceChildren(String(tiles.length), el("span", " " + noun(tiles.length, "aviso", "avisos"), "nx-sr"));
}

// --- Notificaciones de Plane: solo lectura; se marcan como leídas en Plane. --------------------
const CHANGES = { mention: "te ha mencionado en", state: "ha cambiado el estado de", priority: "ha cambiado la prioridad de",
  assignees: "ha cambiado los asignados de", comment: "ha comentado en", dates: "ha cambiado las fechas de", created: "ha creado",
  name: "ha cambiado el título de", description: "ha editado la descripción de", labels: "ha cambiado las etiquetas de", other: "ha actualizado" };
function planeLink(value) {
  const workspace = session?.workspace?.slug, prefix = "/" + encodeURIComponent(workspace ?? "") + "/";
  if (!workspace || typeof value !== "string" || !value.startsWith(prefix) || value.includes("\\")) return null;
  const url = new URL(value, PLANE);
  return url.origin === PLANE && url.pathname.startsWith(prefix) ? url.href : null;
}
function notifications(value) {
  const card = $("[data-notifs]"), list = $("[data-notif-list]"), count = $("[data-notif-count]");
  if (value === "forbidden") { card.hidden = true; return; }
  if (value?.schema_version !== "nexo-notificaciones.v1" || !Array.isArray(value.items)) { list.replaceChildren(el("li", "Las notificaciones no están disponibles ahora.", "nx-notice-none")); return; }
  const unread = (value.unread?.total ?? 0) + (value.unread?.mentions ?? 0);
  count.textContent = unread ? `${unread} sin leer` : "Al día";
  const all = $("[data-notif-all]"), href = planeLink(value.href); if (href) { all.href = href; all.hidden = false; }
  if (!value.items.length) { list.replaceChildren(el("li", "Nada nuevo. Lo que pase en tus piezas aparecerá aquí.", "nx-notice-none")); return; }
  const groups = new Map(), now = new Date();
  list.replaceChildren();
  for (const item of value.items) {
    const group = dayGroup(item.created_at, { now });
    if (!groups.has(group)) {
      const section = el("li", undefined, "nx-notif-group"), entries = el("ul", undefined, "nx-notif-entries"); entries.setAttribute("role", "list");
      section.append(el("h3", group), entries); list.append(section); groups.set(group, entries);
    }
    const link = planeLink(item.work_item?.href), row = el(link ? "a" : "div", undefined, "nx-notif" + (item.read ? "" : " is-unread")); if (link) row.href = link;
    const avatar = el("span", [...(item.actor?.display_name?.trim() || "Plane")][0].toUpperCase(), "nx-notif-avatar"); avatar.setAttribute("aria-hidden", "true");
    const text = el("span", undefined, "nx-notif-text");
    if (item.actor?.display_name) text.append(el("b", item.actor.display_name), " ");
    text.append(CHANGES[item.kind] ?? CHANGES.other, " ", el("b", `${item.work_item?.key ?? ""} ${item.work_item?.name ?? ""}`.trim()));
    if (item.kind === "state" && item.value) text.append(` a «${item.value}»`);
    const meta = el("small"); meta.append(item.project?.name ?? item.project?.identifier ?? "Plane");
    const absolute = displayDate(item.created_at);
    if (absolute) { const when = el("time", displayRelativeDate(item.created_at, { now })); when.dateTime = item.created_at; when.title = absolute; meta.append(" · ", when); }
    text.append(meta);
    const dot = el("span", undefined, "nx-unread-dot"); if (item.read) dot.hidden = true; else dot.append(el("span", "Sin leer", "nx-sr"));
    row.append(avatar, text, dot); const li = el("li"); li.append(row); groups.get(group).append(li);
  }
}

// --- Resumen de un cliente (oiksys-ads.v1): totales del periodo y lo que pide una mirada. ------
const VERDICTS = { bad: "Cara", warn: "Vigilar", insufficient: "Pocos datos", good: "En rumbo", unknown: "Sin lectura de Jev" };
const number = new Intl.NumberFormat("es-ES");
const money = (value, currency) => dinero(value, currency);
const percent = value => value == null ? null : `${Number(value) > 0 ? "+" : ""}${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(Number(value))} %`;
let clients, adsRequest = 0;

function adsStatus(text) { $("[data-ads]").replaceChildren(el("p", text, "shell-small")); $("[data-ads]").firstChild.setAttribute("role", "status"); }
async function loadClients() {
  const select = $("[data-ads-client]");
  clients = [];
  try {
    const value = await get(new URL("clients", ADS));
    if (value?.schema !== "oiksys-ads.clients.v1" || !Array.isArray(value.clients)) throw new Error("request_failed");
    clients = value.clients.filter(c => c.wall_enabled);
  } catch (error) {
    if (error instanceof Unauthenticated) return signedOut();
    clients = null; select.replaceChildren(el("option", "Sin clientes", undefined)); return adsStatus("Anuncios no está disponible ahora. Vuelve a probar en un rato.");
  }
  if (!clients.length) { select.replaceChildren(el("option", "Sin clientes", undefined)); return adsStatus("Todavía no tienes clientes con anuncios."); }
  select.replaceChildren(...clients.map(c => { const o = el("option", c.name); o.value = c.id; return o; }));
  select.disabled = false;
  loadSummary();
}

function metric(label, value, change, better) {
  const box = el("div", undefined, "mv-metric"), shown = percent(change);
  box.append(el("span", label, "mv-metric-label"), el("b", value, "mv-metric-value"));
  if (shown) {
    const good = better === "up" ? Number(change) > 0 : better === "down" ? Number(change) < 0 : null;
    box.append(el("small", `${shown} vs. anterior`, "mv-change" + (good === true ? " is-good" : good === false ? " is-bad" : "")));
  } else box.append(el("small", "Sin periodo anterior", "mv-change"));
  return box;
}
function group(g) {
  const card = el("section", undefined, "nx-card mv-group");
  const head = el("div", undefined, "nx-brief-row"); head.append(el("h2", `Gasto en ${g.currency}`, "nx-brief-title"));
  if (g.data_origin === "synthetic") head.append(el("span", "Datos de ejemplo", "mv-tag"));
  const grid = el("div", undefined, "mv-metrics"), c = g.current ?? {}, d = g.change ?? {};
  grid.append(metric("Gasto", money(c.spend, g.currency), d.spend_percent), metric("Leads", c.leads == null ? "—" : number.format(c.leads), d.leads_percent, "up"),
    metric("Coste por lead", money(c.cpl, g.currency), d.cpl_percent, "down"));
  card.append(head, grid);
  const cov = g.coverage;
  if (cov && cov.days_with_rows < cov.requested_days) card.append(el("p", `Con datos ${cov.days_with_rows} de ${cov.requested_days} días.`, "shell-small"));
  return card;
}
function attention(ads) {
  const card = el("section", undefined, "nx-card mv-attention"), counts = ads.kpis?.by_verdict ?? {};
  card.append(el("h2", "Lo que pide una mirada", "nx-brief-title"));
  const chips = el("ul", undefined, "mv-verdicts");
  for (const [key, label] of Object.entries(VERDICTS)) if (counts[key] > 0) { const li = el("li", undefined, "mv-verdict is-" + key); li.append(el("b", String(counts[key])), " ", label); chips.append(li); }
  if (chips.children.length) card.append(chips);
  const hot = (ads.results ?? []).filter(ad => ["bad", "warn"].includes(ad.verdict?.class));
  if (!hot.length) { card.append(el("p", "Ningún anuncio Caro ni en Vigilar en este periodo.", "shell-small")); return card; }
  const list = el("ul", undefined, "mv-ads-list");
  for (const ad of hot) {
    const li = el("li", undefined, "mv-ad"), m = ad.metrics?.[0];
    const name = el("span", undefined, "mv-ad-name"); name.append(el("b", ad.name ?? "Anuncio"));
    if (m) name.append(el("small", `${money(m.current?.spend, m.currency)} · CPL ${money(m.current?.cpl, m.currency)}`));
    li.append(name, el("span", ad.verdict.uncertain ? "Jev duda" : VERDICTS[ad.verdict.class], "mv-verdict is-" + ad.verdict.class));
    list.append(li);
  }
  card.append(list);
  return card;
}
async function loadSummary() {
  const form = $("[data-ads-form]"), client = form.client.value, period = form.period.value, request = ++adsRequest;
  if (!client) return;
  $("[data-ads]").setAttribute("aria-busy", "true");
  const path = `clients/${encodeURIComponent(client)}/`, query = new URLSearchParams({ period });
  try {
    const [totals, ads] = await Promise.all([get(new URL(`${path}totals?${query}`, ADS)),
      get(new URL(`${path}ads?${new URLSearchParams({ period, order: "attention", limit: "5" })}`, ADS))]);
    if (request !== adsRequest) return;
    if (totals?.schema !== "oiksys-ads.totals.v1" || ads?.schema !== "oiksys-ads.ads.v1") throw new Error("request_failed");
    const blocks = totals.groups.map(group);
    $("[data-ads]").replaceChildren(...(blocks.length ? blocks : [el("p", "Sin gasto en este periodo.", "shell-small")]), attention(ads));
  } catch (error) {
    if (request !== adsRequest) return;
    if (error instanceof Unauthenticated) return signedOut();
    adsStatus(error.status === 404 ? "Este cliente no está disponible." : "Anuncios no está disponible ahora. Vuelve a probar en un rato.");
  } finally { if (request === adsRequest) $("[data-ads]").removeAttribute("aria-busy"); }
}
$("[data-ads-form]").addEventListener("change", loadSummary);

// --- Sesión ----------------------------------------------------------------------------------
function ready() { root.removeAttribute("data-pending"); }
function signedOut() {
  session = null;
  for (const node of $$("[data-personal]")) node.replaceChildren();
  $("[data-session-error]").hidden = false;
  root.dataset.signedOut = "";
  navigator.serviceWorker?.controller?.postMessage("vaciar");
  ready();
}
$("[data-logout]").addEventListener("click", async () => {
  const button = $("[data-logout]"); button.disabled = true;
  try {
    const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "content-type": "application/json", "x-csrf-token": session.csrf_token } });
    if (!response.ok && response.status !== 401) throw new Error("logout_failed");
    location.replace(base.href);
  } catch { button.disabled = false; button.textContent = "No se pudo salir. Reintenta"; }
});

async function start() {
  $("[data-today-date]").textContent = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  try {
    session = await get("/auth/session");
    if (!session?.authenticated || !session.workspace?.slug) throw new Unauthenticated();
  } catch { return signedOut(); }
  if (session.user?.is_guest) return location.replace(base.href);
  showTab();
  // Avisos y notificaciones llegan juntos y se muestran a la vez: la página no salta mientras carga.
  const [notice, notif] = await Promise.allSettled([get("/api/sections/notices"), get("/api/sections/notifications")]);
  if ([notice, notif].some(r => r.reason instanceof Unauthenticated)) return signedOut();
  notices(notice.value?.schema_version === "nexo-avisos.v1" ? notice.value : null);
  notifications(notif.reason?.status === 403 ? "forbidden" : notif.value);
  ready();
}
addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
start();
