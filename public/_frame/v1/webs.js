// OikSys frame v1 · Webs inside the new frame (/next/webs/). The screen is today's /webs.js, unchanged: the same
// views, requests, checks and texts. This script gives it the session of the frame, the request helper it expects
// and the class names of the frame's components (styles of its own in /_frame/v1/webs.css).
import { session } from "./page.js";
import T from "./es.js";
import { el } from "./dom.js";
import { mountWebs } from "../../webs.js";
import UI from "./webs-classes.js";
import PAGES from "./pages.js";

const host = document.querySelector("[data-ok-webs]");


if (session && host) {
  let live = true;
  // A session that ended in the middle: Webs leaves the page (its views may hold a publish key) and the person is told.
  function ended() {
    if (!live) return;
    live = false;
    webs.hide();
    host.replaceChildren(el("div", { class: "ok-alert is-warn", role: "alert" }, el("div", {}, el("b", { text: T.frame.noSession })), el("a", { class: "ok-btn is-sm is-primary", href: location.pathname, text: T.frame.again })));
  }
  // The request helper /webs.js expects from its page (get() in /shell.js): JSON, the HTTP status and the BFF's
  // code on a failure, and "authentication_required" when the session is gone.
  async function request(path, options = {}) {
    if (!live) throw new Error("authentication_required");
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(65_000), ...options });
    if (response.status === 401) { ended(); throw new Error("authentication_required"); }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw Object.assign(new Error("request_failed"), { status: response.status, code: body?.error?.code });
    }
    const value = await response.json();
    if (!live) throw new Error("authentication_required");
    return value;
  }
  const webs = mountWebs({ host, request, csrfHeaders: () => ({ "content-type": "application/json", "x-csrf-token": session.csrf_token }), getSession: () => (live ? session : null), ui: UI, guide: PAGES["guia-webs"] });
  webs.show({ slug: new URLSearchParams(location.search).get("web") });
}
