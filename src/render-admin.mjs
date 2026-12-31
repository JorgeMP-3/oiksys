// Administración (/equipo/): who comes in, with which role, and what each person can see. One page for every company:
// what a company does not have, the server does not answer, and the page does not mention it.
import { APP_OF } from "../public/_frame/v1/menu-model.js";
import A from "../public/_frame/v1/es-admin.js";
import { INSTALLATION } from "./installation.mjs";
import { workDocument } from "./render-layout.mjs";

const VIEWS = [["people", "?"], ["roles", "?ver=puestos"], ["record", "?ver=registro"], ["settings", "?ver=ajustes"], ["company", "?ver=empresa"]];
export function adminPage({ matrix, ...options }) {
  // The applications of this company that have a page. The others only show when somebody already has a permission.
  const installed = ["clientes", ...matrix.sections.filter((section) => section.status === "module").map((section) => APP_OF[section.id]).filter(Boolean), ...(options.site.mcpUrl ? ["mcp"] : [])];
  return workDocument({ ...options, current: "administration", title: A.title, script: "/_frame/v1/admin.js", styles: ["/_frame/v1/admin.css", "/_frame/v1/company.css", "/_frame/v1/pieces.css", "/_frame/v1/agent-record.css", "/_frame/v1/admin-people.css", "/_frame/v1/admin-programs.css", "/_frame/v1/admin-roles.css", "/_frame/v1/admin-record.css"], action: { id: "invite", label: A.invite },
    views: VIEWS.map(([id, href]) => ({ id, label: A.views[id], href })), main: `<div class="ok-app-root" data-ok-admin data-issuer="${INSTALLATION.loginIssuer}" data-installed="${installed.join(" ")}"></div>` });
}
