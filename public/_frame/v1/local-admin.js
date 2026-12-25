import { session } from "./page.js";

if (session?.user?.can_manage_roles === true) {
  const [{ startLocalAdministration }, { startLocalSettings }] = await Promise.all([
    import("/equipo/admin.js"), import("/equipo/panel.js"),
  ]);
  await Promise.all([startLocalAdministration(session), startLocalSettings(session)]);
}
