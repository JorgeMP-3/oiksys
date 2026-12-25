import { chromium, webkit } from "/srv/oiksys/node_modules/playwright-core/index.mjs";
export const BASE = process.env.BASE ?? "http://localhost:5393";
export { chromium, webkit };
export const DESK = { viewport: { width: 1440, height: 1000 } };
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
export async function ctx(browser, opts = {}, { theme = null, mode = "light" } = {}) {
  const c = await browser.newContext({ locale: "es-ES", colorScheme: mode, ...opts });
  await c.addInitScript(([theme]) => { try { localStorage.setItem("ok:frame", "next"); if (theme) localStorage.setItem("ok:theme", theme); } catch {} }, [theme]);
  return c;
}
