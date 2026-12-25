// The strip of the proposal (choices.mjs). It runs before the first paint, so that a choice does not flash: what is in
// the address wins, and it is remembered in this tab, so that two tabs can be compared side by side.
(() => {
  const root = document.documentElement, KEY = "pr:", ATTRIBUTE = { letra: "okType", boton: "okMain", falta: "okMissing" }, FIRST = { letra: "sobria", boton: "arriba", falta: "si" };
  const asked = new URLSearchParams(location.search), kept = (name) => { try { return sessionStorage.getItem(KEY + name); } catch { return null; } };
  const keep = (name, value) => { try { sessionStorage.setItem(KEY + name, value); } catch { /* private mode */ } };
  const now = Object.fromEntries(Object.entries(FIRST).map(([name, first]) => [name, asked.get(name) ?? kept(name) ?? first]));
  const apply = () => { for (const [name, attribute] of Object.entries(ATTRIBUTE)) root.dataset[attribute] = now[name]; };
  apply();
  for (const name of Object.keys(now)) if (asked.has(name)) keep(name, now[name]);

  document.addEventListener("DOMContentLoaded", () => {
    const strip = document.querySelector(".pr-strip"), menu = strip.querySelector("details"), save = strip.querySelector("[data-save]"), restart = strip.querySelector("[data-restart]");
    const mark = () => { for (const button of strip.querySelectorAll("[data-choice] button")) button.setAttribute("aria-pressed", String(now[button.parentElement.dataset.choice] === button.value)); };
    const enter = (name, value) => { const to = new URLSearchParams(location.search); to.set(name, value); location.assign(location.pathname + "?" + to); };
    save.value = kept("guardar") ?? "ok";
    mark();
    strip.addEventListener("click", (event) => {
      const button = event.target.closest("[data-choice] button");
      if (!button) return;
      const name = button.parentElement.dataset.choice, to = new URLSearchParams(location.search);
      now[name] = button.value;
      keep(name, button.value);
      to.set(name, button.value);
      history.replaceState(history.state, "", location.pathname + "?" + to);
      apply();
      mark();
    });
    const role = strip.querySelector("[data-role]");
    // On a module's page the frame (including the current role) arrives after this strip.
    if (document.querySelector("main[data-ok-frame]")) menu.addEventListener("toggle", () => {
      const current = document.querySelector(".ok-who-name small")?.textContent;
      role.selectedIndex = [...role.options].findIndex(option => current === "" ? option.value === "sin" : option.text === current);
    });
    role.addEventListener("change", (event) => { const to = new URLSearchParams(); to.set("rol", event.target.value); location.assign("/next/?" + to); });
    save.addEventListener("change", () => { keep("guardar", save.value); enter("guardar", save.value); });
    restart.addEventListener("click", async () => {
      restart.disabled = true;
      const done = await fetch("/auth/session").then((answer) => answer.json()).then(({ csrf_token: token }) => fetch("/demo/restart", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": token }, body: "{}" })).then((answer) => answer.ok, () => false);
      restart.disabled = false;
      if (!done) { restart.nextElementSibling.textContent = restart.dataset.failed; return; }
      try { for (const key of Object.keys(sessionStorage)) if (key.startsWith("ok:draft:")) sessionStorage.removeItem(key); } catch { /* private mode */ }
      keep("guardar", "ok");
      location.assign("/next/?guardar=ok");
    });
    document.addEventListener("click", (event) => { if (menu.open && !menu.contains(event.target)) menu.open = false; });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); event.stopPropagation(); } }, true);
  });
})();
