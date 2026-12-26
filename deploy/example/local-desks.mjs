// Standalone examples use the same local stand-ins for profile menus and the administration.
import { adminRoutes } from "./admin-data.mjs";

export function localDesks({ transport, base, menus }) {
  const admin = adminRoutes({ transport, base });
  return async (req, res, url) => {
    if (await admin(req, res, url)) return true;
    if (!url.pathname.startsWith("/api/views/v1")) return false;
    const response = await fetch(base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
    const session = response.ok ? await response.json() : null;
    return menus.answer(req, res, url, session);
  };
}
