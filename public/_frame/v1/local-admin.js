import { session } from "./page.js";

if (session?.user?.can_manage_roles === true) await Promise.all([import("/equipo/admin.js"), import("/equipo/panel.js")]);
