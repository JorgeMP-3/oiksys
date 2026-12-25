// OikSys frame v1 · Administración of a company with Plane: the frame first, and then the panel of the module.
import { session } from "./page.js";

if (session?.user?.can_manage_roles === true) await Promise.all(["/equipo/panel.js", "/equipo/admin.js", "/equipo/agent-link.js"].map((file) => import(file)));
