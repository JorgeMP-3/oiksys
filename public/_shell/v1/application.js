// The page of an installed application, seen inside the portal (docs/contracts/oiksys-shell-v1.md, «An application in its
// frame»). It is the one script its author links, before their own. Its document has an origin of its own and no other
// address than its door (docs/application-barrier.md), so by itself the address of the browser would not follow it, going
// back would not find it after a reload, and there would be nowhere to keep a note while the tab is open. This tells the
// page around it, which keeps those things and does them. It gives the application nothing: whatever is said here is only
// a request, and the portal looks at it as such.
(() => {
  const [, door] = /^(\/_app\/[\w-]{80})\//.exec(location.pathname) ?? [], around = globalThis.parent, portal = location.origin;
  if (!door || around === globalThis) return;
  const page = Math.random().toString(36).slice(2), tell = (what, more) => around.postMessage({ oiksys: what, page, ...more }, portal);
  const placeOf = ({ pathname, search, hash }) => pathname.slice(door.length) + search + hash;
  const mine = (url) => url.origin === portal && url.pathname.startsWith(door + "/") && !url.pathname.startsWith(door + "/api/");
  const own = Object.fromEntries(["pushState", "replaceState"].map((name) => [name, history[name].bind(history)]));

  // What the portal kept of this application comes in the name of the frame, which is there before any other script.
  const [, look = "", given] = /^(ok:[^;]*(?:;(?:theme|mode)=[a-z]+)*)?(?:;kept=(.*))?$/s.exec(globalThis.name) ?? [];
  const kept = (() => { try { return JSON.parse(decodeURIComponent(given)) ?? {}; } catch { return {}; } })();
  const notes = new Map(Object.entries(kept.notes ?? {})), LONGEST = 20_000;
  let seen = look;
  const label = () => { globalThis.name = `${seen};kept=${encodeURIComponent(JSON.stringify({ notes: Object.fromEntries(notes) }))}`; };
  if (kept.state != null && kept.at === placeOf(location)) own.replaceState(kept.state, "");
  label();
  function note(change) {
    const before = new Map(notes);
    change();
    if (JSON.stringify([...notes]).length > LONGEST) {
      notes.clear();
      for (const [key, value] of before) notes.set(key, value);
      throw new DOMException("There is no room for more", "QuotaExceededError");
    }
    label();
    tell("keep", { notes: Object.fromEntries(notes) });
  }
  // The browser refuses it to a document with an origin of its own. This one is of the application, of whoever has it open
  // and of this tab, and lasts as long as the tab.
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: Object.freeze({
    get length() { return notes.size; }, key: (n) => [...notes.keys()][n] ?? null, getItem: (key) => notes.get(String(key)) ?? null,
    setItem: (key, value) => note(() => notes.set(String(key), String(value))), removeItem: (key) => note(() => notes.delete(String(key))), clear: () => note(() => notes.clear()),
  }) });
  // A 401 can be of the session. Only the portal knows, and it is told to look.
  const ask = globalThis.fetch;
  globalThis.fetch = async (...asked) => { const answer = await ask(...asked); if (answer.status === 401) tell("ended"); return answer; };

  // A place of the application is a place in the history of the page around it, and only there: that is what survives a
  // reload in every browser.
  history.pushState = (state, unused, url) => { own.replaceState(state, unused, url); tell("push", { at: placeOf(location), state }); };
  history.replaceState = (state, unused, url) => { own.replaceState(state, unused, url); tell("stay", { at: placeOf(location), state }); };
  const moved = () => tell("stay", { at: placeOf(location), state: history.state });
  addEventListener("hashchange", moved);
  addEventListener("pageshow", ({ persisted }) => persisted && moved());

  addEventListener("message", ({ source, origin, data }) => {
    if (source !== around || origin !== portal) return;
    if (data?.oiksys === "look") { globalThis.oiksysTheme?.set({ theme: data.theme, mode: data.mode }); seen = data.name; label(); }
    if (data?.oiksys !== "show" || typeof data.at !== "string" || data.at === placeOf(location)) return;
    const before = location.href, to = new URL(door + data.at, portal);
    if (!mine(to)) return;
    own.replaceState(data.state, "", to.href);
    dispatchEvent(new PopStateEvent("popstate", { state: data.state }));
    if (new URL(before).hash !== to.hash) dispatchEvent(new HashChangeEvent("hashchange", { oldURL: before, newURL: to.href }));
  });

  const plain = (event) => !(event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
  const here = (target) => !target || target.toLowerCase() === "_self";
  function go(event, to) {
    if (!mine(to)) {
      // The page of a client, the one of the key, or the accepted program outside. The portal knows which ones, and goes to no other.
      event.preventDefault();
      if (!to.pathname.startsWith("/_app/")) tell("open", { at: to.origin === portal ? to.pathname + to.search : to.href });
      return;
    }
    event.preventDefault();
    // Inside the same page the browser goes to the place and says so; it is only one more step of the history.
    if (to.hash && to.href.split("#")[0] === location.href.split("#")[0]) {
      const same = to.href === location.href;
      location.replace(to.href);
      if (!same) tell("push", { at: placeOf(to), state: null });
    } else tell("go", { at: placeOf(to) });
  }
  addEventListener("click", (event) => {
    const link = event.composedPath().find((node) => node.localName === "a" && node.hasAttribute?.("href"));
    if (!link || !plain(event) || link.hasAttribute("download") || !/^https?:$/.test(link.protocol)) return;
    // No window opens from here. What goes out of the application goes in this tab, whatever its link says.
    const to = new URL(link.href);
    if (here(link.target) || !mine(to)) go(event, to);
  });
  // A form that only asks, as a search, is a link that is written.
  addEventListener("submit", (event) => {
    const form = event.target, by = event.submitter, of = (name) => by?.getAttribute("form" + name) ?? form.getAttribute(name);
    if (event.defaultPrevented || (of("method") ?? "get").toLowerCase() !== "get" || !here(of("target"))) return;
    const to = new URL(of("action") || location.href, document.baseURI);
    to.search = new URLSearchParams([...new FormData(form, by)].map(([name, value]) => [name, String(value.name ?? value)]));
    to.hash = "";
    if (mine(to)) go(event, to);
  });

  tell("here", { at: placeOf(location) });
})();
