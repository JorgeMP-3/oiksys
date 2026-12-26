import { randomUUID } from "node:crypto";
import { CompanyStore, initialCompany } from "./company-store.mjs";
import { sectionName } from "../public/_frame/v1/menu-model.js";
import { originalCopy } from "../public/_frame/v1/client-words.js";
import { CLIENT_NOUN } from "./installation.mjs";
import { INSTALLED } from "./modules.mjs";
import T from "../public/_frame/v1/es.js";

const original = originalCopy(CLIENT_NOUN);
const sources = { studio: ["pieces"], results: ["signals"] };

// The editor shows role templates, never a particular person's exceptions,
// clients, projects or session. The actual page still uses its own catalogue.
async function catalogue(tx, matrix, access, published, permissions) {
  const levels = await access.matrix(tx);
  const templates = INSTALLED.size ? await permissions.templates(tx) : {};
  const tools = (await published?.published(tx) ?? []).filter(m => m.publicacion.nivel !== "personal");
  const grants = tools.length ? await tx.query("SELECT role, herramienta FROM permisos_herramientas_rol WHERE permitido") : [];
  const sections = matrix.sections.filter(s => s.status !== "soon" && !["administration", "paid", "clients"].includes(s.id));
  const entries = sections.map(section => ({
    id: section.id, label: original(sectionName(matrix, section)), icon: section.icon ?? "apps", about: original(section.description ?? ""),
    application: section.id !== "home", brings: sources[section.id] ?? [],
  }));
  entries.push({ id: "clients", label: original(T.frame.entries.clients), icon: matrix.clientIcon ?? "clients", about: "", application: false, brings: [] });
  for (const tool of tools) entries.push({ id: "tool:" + tool.nombre, label: tool.titulo, icon: "tool",
    application: true, about: tool.descripcion, brings: [] });
  const people = matrix.roles.filter(r => r.id !== "client").map(({ id: role, label }) => {
    const sees = id => {
      if (!["full", "partial"].includes(levels[role]?.[id])) return false;
      if (!INSTALLED.has(id)) return true;
      return Object.values(templates[role]?.[id] ?? {}).some(scope => scope === "*" || scope.length > 0);
    };
    const may = sections.filter(({ id }) => sees(id) || (["studio", "results"].includes(id) && sees("paid"))).map(s => s.id);
    may.push("clients");
    for (const tool of tools) {
      if (tool.publicacion.nivel === "grupo" && !tool.publicacion.roles.includes(role)) continue;
      if (grants.some(row => row.role === role && row.herramienta === tool.id)) may.push("tool:" + tool.nombre);
    }
    return { role, name: label, may, sources: may.flatMap(id => sources[id] ?? []),
      blocks: may.filter(id => ["ads", "crm", "studio", "plan", "webs"].includes(id) || INSTALLED.get(id)?.manifest.interfaz?.cliente) };
  });
  return { entries, people };
}

export function companyService({ db, matrix, access, published, permissions, now }) {
  const store = new CompanyStore(db, initialCompany(matrix), now);
  const drafts = new Map();
  return {
    store,
    async answer(action, body, session, authorized) {
      const result = await store.perform(action, body, session.user, authorized, tx => catalogue(tx, matrix, access, published, permissions));
      if (action !== "preview") return result;
      const id = randomUUID();
      drafts.set(id, { ...result, id, owner: session.id, expires: now() + 300_000 });
      if (drafts.size > 32) drafts.delete(drafts.keys().next().value);
      return { id, company: result.company };
    },
    preview(id, session) {
      const draft = drafts.get(id);
      if (draft?.owner === session.id && draft.expires > now() && session.user.is_guest === false
        && session.user.can_manage_roles === true) {
        draft.expires = now() + 300_000;
        return draft;
      }
      return null;
    },
  };
}
