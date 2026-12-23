// Shared by browser and BFF: closed options, with no personal data or permissions.
export const ROLES = { admin: "Administrador", management: "Gerencia / CEO", studio: "Estudio", paid: "Paid Media", accounts: "Cuentas", agile: "Agile Coach", administration: "Administración" };
export const DEPARTMENTS = { studio: "Estudio", paid: "Paid Media", accounts: "Cuentas", agile: "Agile", administration: "Administración", management: "Gerencia" };
export const THEMES = { light: "Claro", dark: "Oscuro" };
export const BACKGROUNDS = { neutral: "Gris neutro", warm: "Gris cálido", cool: "Gris frío" };
export const APPLICATIONS = { plane: "Plane", analysis: "Analysis (retirado)", grapheus: "Grapheus", crm: "CRM", correo: "Correo", recepcion: "Recepción", mcp: "Conectores MCP", clickup: "ClickUp", vault: "Vaultwarden" };
export const INTERESTS = { resultados: "Resultados e informes", creatividad: "Diseño y piezas", clientes: "Clientes y ventas", organizacion: "Organizar el trabajo", automatizacion: "IA y automatización", comunicacion: "Correo y WhatsApp" };
export const BLOCKS = { today: "Hoy", alerts: "Alertas de Jev", grapheus: "Grapheus", pending: "Pendientes", review: "En revisión", ready: "Listas para publicar" };
const defaults = { management: ["alerts", "today", "ready", "pending", "review", "grapheus"], accounts: ["today", "pending", "review", "alerts", "grapheus", "ready"], studio: ["grapheus", "pending", "review", "today", "ready", "alerts"] };
export const profileBlockOrder = profile => profile.block_order ?? defaults[profile.proposed_role] ?? Object.keys(BLOCKS);
export function profileAllowsBlock(profile, key) {
  if (profile.block_order !== null) return profile.block_order.includes(key);
  if (!profile.apps.length || key === "today") return true;
  const apps = { alerts: ["analysis"], grapheus: ["grapheus"], pending: ["plane", "grapheus"], review: ["grapheus"], ready: ["analysis", "grapheus"] };
  return apps[key]?.some(app => profile.apps.includes(app)) ?? false;
}
export function emptyProfile() { return { version: 1, status: "new", proposed_role: null, proposed_department: null, theme: "light", background: "neutral", apps: [], interests: [], block_order: null, dismissed: [] }; }
export function validateProfile(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_profile");
  const allowed = Object.keys(emptyProfile());
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error("unknown_profile_field");
  const p = { ...emptyProfile(), ...value };
  if (p.version !== 1 || !["new", "complete", "skipped"].includes(p.status) || (p.proposed_role !== null && !Object.hasOwn(ROLES, p.proposed_role)) || (p.proposed_department !== null && !Object.hasOwn(DEPARTMENTS, p.proposed_department)) || !Object.hasOwn(THEMES, p.theme) || !Object.hasOwn(BACKGROUNDS, p.background)) throw new Error("invalid_profile");
  for (const [field, options, max] of [["apps", APPLICATIONS, 9], ["interests", INTERESTS, 6], ["block_order", BLOCKS, Object.keys(BLOCKS).length], ["dismissed", null, 200]]) {
    const list = p[field];
    if (field === "block_order" && list === null) continue;
    if (!Array.isArray(list) || list.length > max || new Set(list).size !== list.length || list.some(id => typeof id !== "string" || (options ? !Object.hasOwn(options, id) : !/^(?:app|news):[a-zA-Z0-9._:/@+-]{1,64}$/.test(id)))) throw new Error(`invalid_${field}`);
    p[field] = [...list];
  }
  return p;
}
// Only keys received with real rows: it never invents blocks or widens permissions.
export function profileBlocks(profile, panel) {
  const p = validateProfile(profile ?? {});
  const order = profileBlockOrder(p);
  return order.filter(key => {
    const block = panel?.[key];
    if (!block || block.error || !Array.isArray(block.items) || !block.items.length) return false;
    if (!profileAllowsBlock(p, key)) return false;
    return true;
  });
}
// A short and stable id even with Unicode or long tags; it does not depend on the URL of the release.
export function newsRecommendationId(repo, tag) {
  let hash = 14695981039346656037n;
  for (const char of `${repo}\0${tag}`) hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0))) * 1099511628211n);
  return `news:${hash.toString(16).padStart(16, "0")}`;
}
export function recommendations(profile, apps, news = [], { example = false, limit = 6 } = {}) {
  const p = validateProfile(profile ?? {}), dismissed = new Set(p.dismissed);
  const score = app => (app.audience?.roles?.includes(p.proposed_role) ? 2 : 0) + (app.audience?.interests ?? []).filter(i => p.interests.includes(i)).length * 2 + (p.apps.includes(app.id) ? 1 : 0);
  const ranked = apps.map(app => ({ app, score: score(app) })).filter(x => x.score > 0);
  const tools = apps.flatMap(app => (app.recommendations ?? [app]).map(item => ({
    ...item, source_app: app.id, profile_app: item.profile_app ?? app.id,
  })));
  const items = tools.map(app => ({ app, score: score({ ...app, id: app.profile_app }) }))
    .filter(({ app, score }) => score > 0 && !p.apps.includes(app.profile_app) && !dismissed.has(`app:${app.source_app}`))
    .map(({ app, score }) => ({ id: `app:${app.id}`, app: app.source_app, title: app.name,
      text: app.audience.description, href: app.activation_url, help: app.help_url,
      action_label: app.activation_label ?? "Probar / abrir", availability_note: app.availability_note ?? null,
      kind: "Herramienta", score }));
  if (!example) for (const item of news) {
    const match = ranked.find(({ app }) => app.id === item.app);
    if (!match || !item.repo || !item.tag) continue;
    items.push({ id: newsRecommendationId(item.repo, item.tag), app: item.app, title: item.title, text: `Novedad de ${match.app.name}`, href: match.app.activation_url, help: item.url, kind: "Novedad", date: item.date, score: match.score + 1 });
  }
  return items.filter(i => !dismissed.has(i.id)).sort((a, b) => b.score - a.score || String(b.date ?? "").localeCompare(String(a.date ?? "")) || a.id.localeCompare(b.id)).filter((item, index, all) => all.findIndex(i => i.id === item.id) === index).slice(0, limit);
}
