// What a stored profile may hold (GET and PATCH /api/profile), shared by browser and BFF: closed options, with no
// personal data or permissions. Interests, background, applications and blocks are of the interface before: nobody
// chooses them any more, and whoever has them stored can read them and delete them in Mi perfil.
import { PROFILE_OPTIONS } from "../src/installation-roles.mjs";
export const { roles: ROLES, departments: DEPARTMENTS } = PROFILE_OPTIONS;
export const THEMES = { light: "Claro", dark: "Oscuro" };
export const BACKGROUNDS = { neutral: "Gris neutro", warm: "Gris cálido", cool: "Gris frío" };
export const APPLICATIONS = { plane: "Plane", analysis: "Analysis (retirado)", grapheus: "Grapheus", crm: "CRM", correo: "Correo", recepcion: "Recepción", mcp: "Conectores MCP", clickup: "ClickUp", vault: "Vaultwarden" };
export const INTERESTS = { resultados: "Resultados e informes", creatividad: "Diseño y piezas", clientes: "Clientes y ventas"/*installation.clientNoun*/, organizacion: "Organizar el trabajo", automatizacion: "IA y automatización", comunicacion: "Correo y WhatsApp" };
export const BLOCKS = { today: "Hoy", alerts: "Alertas de los anuncios", grapheus: "Grapheus", pending: "Pendientes", review: "En revisión", ready: "Listas para publicar" };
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
