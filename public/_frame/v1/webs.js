// OikSys frame v1 · Webs inside the frame (/next/webs/). The screen is /webs.js, unchanged: the same
// views, requests, checks and texts. This script gives it the session of the frame, the request helper it expects
// and the class names of the frame's components (styles of its own in /_frame/v1/webs.css).
import { session } from "./page.js";
import { ask } from "./session.js";
import { mountWebs } from "../../webs.js";
import UI from "./webs-classes.js";
import PAGES from "./pages.js";

const host = document.querySelector("[data-ok-webs]");

if (session && host) {
  // The request helper /webs.js expects from its page: JSON, and the HTTP status and the BFF's code on a failure.
  async function request(path, options = {}) {
    const response = await ask(path, { signal: AbortSignal.timeout(65_000), ...options });
    if (response.ok) return response.json();
    const body = await response.json().catch(() => null);
    throw Object.assign(new Error("request_failed"), { status: response.status, code: body?.error?.code });
  }
  const webs = mountWebs({ host, request, csrfHeaders: () => ({ "content-type": "application/json", "x-csrf-token": session.csrf_token }), getSession: () => session, ui: UI, guide: PAGES["guia-webs"] });
  // Its views may hold a publish key.
  document.addEventListener("oiksys:session-ended", () => webs.hide());
  webs.show({ slug: new URLSearchParams(location.search).get("web") });
}
