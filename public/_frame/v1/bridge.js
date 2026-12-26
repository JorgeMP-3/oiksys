// Both generations of module pages receive the three pieces the portal writes for this person.
// Only the frame is inserted. Moving the module could drop focus, reload an iframe or lose an error.
import { ask } from "./session.js";
import { guard, startFrame, T } from "./work-frame.js";

async function personalFrame(host, signal) {
  const url = new URL("frame.json", import.meta.url);
  const current = host.dataset.okCurrent || document.body.dataset.okCurrent || document.body.dataset.oiksysModule;
  if (current) url.searchParams.set("current", current);
  else url.searchParams.set("path", location.pathname);
  const response = await ask(url, { signal });
  if (!response.ok) {
    const error = new Error("frame_unavailable");
    error.notice = response.status === 401 ? T.frame.sessionEnded : T.frame.menuDown;
    throw error;
  }
  const frame = await response.json();
  if (frame.version !== 1 || typeof frame.search !== "boolean" || !Array.isArray(frame.catalogue)
    || !frame.rail || !frame.top || !frame.bar) throw new Error("frame_version");
  return frame;
}

const whoOf = (frame) => new DOMParser().parseFromString(frame.rail, "text/html").querySelector(".ok-who-name")?.textContent;
const has = (frame) => frame.catalogue.some((group) => group.items.some((item) => item.id === frame.current));
/** The same person in the same application, which they may still open. */
const ofSame = (now, before) => Boolean(now.current) && now.current === before.current && has(now) && whoOf(now) === whoOf(before);

/** A page with data-ok-frame already links tokens.css and frame.css. The shell still asks for one sheet. */
export async function bridge(host, failed) {
  if (globalThis.parent !== globalThis || document.querySelector(".ok-bridge, .ok-frame, .ok-app")) return;
  const direct = host.hasAttribute("data-ok-frame");
  const content = direct ? host : host.querySelector(":scope > .ox-main") ?? host;
  const shell = document.createElement("div"), style = document.createElement("link");
  const starting = new AbortController(), { signal } = starting;
  // A page may be put away before its frame has even arrived.
  guard(signal);
  const sheet = file => new Promise((resolve, reject) => {
    style.rel = "stylesheet";
    style.href = new URL(file, import.meta.url).href;
    style.onload = resolve;
    style.onerror = () => reject(new Error("frame_styles"));
    document.head.append(style);
  });
  const remove = () => {
    starting.abort();
    shell.remove();
    style.remove();
    if (!direct) host.removeAttribute("data-ok-bridge");
  };
  try {
    let [frame] = await Promise.all([personalFrame(host, signal), direct ? sheet("work.css") : sheet("bridge.all.css")]);
    shell.className = "ok ok-work ok-bridge";
    let framing;
    const put = () => {
      framing?.abort();
      framing = new AbortController();
      shell.replaceChildren();
      shell.insertAdjacentHTML("afterbegin", frame.rail + frame.top + frame.bar);
      const title = shell.querySelector(".ok-band-title");
      // A module outside the catalogue can still say its own name. Never interpret it as HTML.
      if (!title.textContent) title.textContent = content.querySelector("h1")?.textContent || document.title;
      if (content.id) shell.querySelector(".ok-skip").hash = content.id;
      startFrame({ root: shell, source: frame, signal: framing.signal });
    };
    signal.addEventListener("abort", () => framing.abort(), { once: true });
    put();
    if (direct) host.before(shell);
    else host.prepend(shell);
    content.id ||= "ok-main";
    if (!content.hasAttribute("tabindex")) content.tabIndex = -1;
    if (direct) host.classList.add("ok-sheet");
    else host.setAttribute("data-ok-bridge", "");
    document.body.dataset.okCurrent ??= frame.current;
    document.body.dataset.okIssues = frame.issues ? "1" : "0";

    // Another tab can switch accounts or change access while this one is away. Keep the
    // old frame out of view until the server confirms the same menu and search catalogue.
    let turn = 0;
    const check = async () => {
      const mine = ++turn;
      shell.inert = true;
      if (document.hidden) return;
      try {
        const latest = await personalFrame(host, signal);
        if (mine !== turn || signal.aborted) return;
        if (JSON.stringify(latest) === JSON.stringify(frame)) shell.inert = false;
        // Another menu does not need another page: the frame is put again, and what is written in the application stays.
        // Without this application in the menu, or for somebody else, the server decides again what is seen here.
        else {
          const stays = ofSame(latest, frame) && (await import("./work-frame.js")).keeps(latest, frame);
          if (mine !== turn || signal.aborted) return;
          if (!stays) { location.reload(); return; }
          frame = latest;
          put();
          shell.inert = false;
          stays(shell);
        }
      } catch (error) {
        if (mine !== turn || signal.aborted) return;
        remove();
        failed(error);
      }
    };
    document.addEventListener("visibilitychange", check, { signal });
    if (document.hidden) shell.inert = true;
  } catch (error) {
    remove();
    throw error;
  }
}
