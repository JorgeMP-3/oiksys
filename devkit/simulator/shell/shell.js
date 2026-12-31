// Pretend shell · shell.js: adds a minimal side bar, as the OikSys one does, with the test person.
import es from "/_sim/es.mjs";

const host = document.querySelector("[data-oiksys-shell]");
if (host) {
  const bar = document.createElement("aside");
  bar.className = "ox-rail sim-rail";
  const title = document.createElement("strong");
  title.className = "sim-brand";
  title.textContent = es.brand;
  const person = document.createElement("p");
  person.className = "sim-person";
  person.textContent = "…";
  const change = document.createElement("a");
  change.href = `/_sim/?volver=${encodeURIComponent(location.pathname)}`;
  change.textContent = es.change;
  const theme = document.createElement("button");
  theme.type = "button";
  theme.className = "sim-theme";
  theme.textContent = es.theme;
  theme.addEventListener("click", () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("oiksys-sim-tema", root.dataset.theme); } catch { /* no storage: only until it reloads */ }
    if (document.querySelector("iframe[data-caja]")) location.reload(); // the frame of a tool is told once, when it opens
  });
  const notice = document.createElement("p");
  notice.className = "sim-notice";
  notice.textContent = es.synthetic;
  bar.append(title, person, change, theme, notice);
  host.prepend(bar);
  fetch("/_sim/yo", { credentials: "same-origin" })
    .then((r) => r.json())
    .then((me) => {
      person.textContent = me.person ? es.person(me.person.name, me.person.role) : es.noSession;
      if (me.fault) person.textContent += es.withFault(me.fault);
      for (const tool of me.tools ?? []) {
        const group = document.createElement("p"); group.textContent = tool.area;
        const link = document.createElement("a"); link.href = tool.path; link.textContent = tool.title;
        bar.append(group, link);
        for (const block of tool.blocks) {
          const item = document.createElement("a"); item.href = `/__bloques/${tool.path.split("/")[2]}/${block.lugar}/${block.id}`; item.textContent = es.block(block.titulo); bar.append(item);
        }
      }
    })
    .catch(() => { host.dataset.shellError = ""; });
}
