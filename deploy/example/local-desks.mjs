// Standalone examples use the same local stand-ins for profile menus and support.
import { adminRoutes } from "./admin-data.mjs";
import { answerHelp } from "./help-data.mjs";

export function localDesks({ transport, base, menus, problems }) {
  const admin = adminRoutes({ transport, base });
  return async (req, res, url) => {
    if (await admin(req, res, url)) return true;
    const help = url.pathname.startsWith("/api/issues/");
    if (!help && !url.pathname.startsWith("/api/views/v1")) return false;
    const response = await fetch(base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
    const session = response.ok ? await response.json() : null;
    return help ? answerHelp(problems, req, res, url, session) : menus.answer(req, res, url, session);
  };
}
