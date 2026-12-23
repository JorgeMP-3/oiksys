// Capa de interacción del portal: buscador (Ctrl K), viñetas de Aplicaciones, mapa vivo, filtros,
// vídeos de Guías y «Así funciona NEXO». Sin dependencias: animaciones nativas del navegador.
// Cada animación responde a algo y dura 120–300 ms; con movimiento reducido no se mueve nada.
import { paletteGroups } from "./palette-model.js";
const base = new URL("./", import.meta.url);
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
// Keyframes al estilo {opacity:[0,1], transform:[a,b]} → los del navegador. Devuelve cuándo acaba.
function frames(kf) {
  const length = Math.max(...Object.values(kf).map(v => Array.isArray(v) ? v.length : 1));
  return Array.from({ length }, (_, i) => Object.fromEntries(Object.entries(kf).map(([k, v]) => [k, Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v])));
}
function move(targets, kf, { duration = 200, delay = 0, fill = "none" } = {}) {
  const list = (Array.isArray(targets) ? targets : [targets]).filter(Boolean);
  if (still()) return Promise.resolve();
  return Promise.all(list.map((el, i) => el.animate(frames(kf), { duration, delay: typeof delay === "function" ? delay(i) : delay, easing: EASE, fill }).finished.catch(() => {})));
}
// Rutas del portal con la base del build (raíz o /nexo/); /issues/, /auth/ y Plane, tal cual.
const local = href => /^\/(?!\/|issues\/|auth\/|api\/)/.test(href) ? new URL(href.slice(1), base).href : href;
const follow = href => { location.href = local(href); };

// --- Cabecera: se separa del contenido al bajar; su alto lo usan el índice y los anclajes --------
const top = $(".top");
if (top) {
  let ticking = false;
  const set = () => { top.classList.toggle("is-scrolled", scrollY > 8); ticking = false; };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(set); } }, { passive: true }); set();
  new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", `${top.offsetHeight}px`)).observe(top);
}

// --- Avisos efímeros ------------------------------------------------------------------------
function toast(text) {
  const box = $(".nx-toasts"); if (!box) return;
  const note = Object.assign(document.createElement("p"), { className: "nx-toast", textContent: text });
  box.append(note); move(note, { opacity: [0, 1], transform: ["translateY(12px)", "none"] }, { duration: 220 });
  setTimeout(async () => { await move(note, { opacity: [1, 0] }, { duration: 160, fill: "forwards" }); note.remove(); }, 2600);
}

// --- Buscador (Ctrl K o «/») y teclas 1–8 para abrir las apps -------------------------------------
let indexPromise;
const loadIndex = () => indexPromise ??= fetch(new URL("search-index.json", base), { credentials: "same-origin" }).then(r => r.ok ? r.json() : []).catch(() => []);
const palette = {
  el: null, items: [], shown: [], active: 0,
  async build() {
    this.items = await loadIndex();
    this.el = Object.assign(document.createElement("dialog"), { className: "nx-palette" });
    this.el.setAttribute("aria-label", "Buscar en {MARCA}");
    this.el.innerHTML = '<div class="nx-palette-box"><label class="nx-palette-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><span class="nx-sr">Buscar</span><input type="text" role="combobox" aria-expanded="false" aria-controls="nx-results" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Busca una sección, app o guía"></label><ul id="nx-results" role="listbox" aria-label="Resultados"></ul><p class="nx-palette-keys"><span><kbd>↑</kbd><kbd>↓</kbd> moverte</span><span><kbd>Intro</kbd> abrir</span><span><kbd>Esc</kbd> cerrar</span></p></div>';
    document.body.append(this.el);
    const input = $("input", this.el), list = $("ul", this.el);
    input.addEventListener("input", () => this.render(input.value));
    input.addEventListener("keydown", e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); this.select(this.active + (e.key === "ArrowDown" ? 1 : -1)); }
      if (e.key === "Enter") { e.preventDefault(); this.go(this.shown[this.active]); }
    });
    list.addEventListener("click", e => { const li = e.target.closest("[role=option]"); if (li) this.go(this.shown[+li.dataset.i]); });
    list.addEventListener("pointermove", e => { const li = e.target.closest("[role=option]"); if (li && +li.dataset.i !== this.active) this.select(+li.dataset.i); });
    // Esc se atiende en keydown para cerrar con animación; el cancel nativo cierra sin ella.
    this.el.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); this.close(); } });
    this.el.addEventListener("click", e => { if (e.target === this.el) this.close(); });
    this.el.addEventListener("close", () => input.setAttribute("aria-expanded", "false"));
  },
  render(q) {
    const list = $("#nx-results", this.el), header = $("[data-chrome]"), shell = $("[data-nexo-shell]");
    const ready = Boolean(header && $("[data-user-initial]", header)?.textContent) && !shell?.hasAttribute("data-session-pending") && ($("[data-session-error]", shell ?? document)?.hidden ?? true);
    // «hidden» decide el rol; el menú cerrado del móvil solo cambia CSS y conserva sus secciones.
    const sections = ready ? $$("[data-section]", header).filter(link => !link.hidden).map(link => ({ id:link.dataset.section, name:($("span",link)?.textContent ?? link.textContent).trim(), href:link.href, soon:Boolean($("small",link)) })) : [];
    const profile = $("[data-profile-open]"), groups = paletteGroups(this.items, sections, ready && profile && !profile.hidden, q);
    this.shown = groups.flatMap(group => group.items);
    let n = 0;
    list.replaceChildren(...groups.map((group, g) => {
      const section = document.createElement("li"), label = Object.assign(document.createElement("span"), { id:`nx-group-${g}`, className:"nx-palette-group-title", textContent:group.name });
      section.setAttribute("role", "group"); section.setAttribute("aria-labelledby", label.id);
      const options = Object.assign(document.createElement("ul"), { className:"nx-palette-group-options" }); options.setAttribute("role", "presentation");
      options.append(...group.items.map(i => {
        const li = Object.assign(document.createElement("li"), { id: `nx-opt-${n}` });
        li.setAttribute("role", "option"); li.dataset.i = n++;
        const icon = i.action === "profile"
          ? Object.assign(document.createElement("span"), { className:"nx-palette-avatar", textContent:$("[data-user-initial]", header)?.textContent ?? "{MARCA}"[0] })
          : Object.assign(document.createElement("img"), { src:new URL(`brand/apps/${i.icon}.svg`, base).href, alt:"", width:22, height:22 });
        icon.setAttribute("aria-hidden", "true");
        const text = document.createElement("span"); text.append(Object.assign(document.createElement("b"), { textContent: i.name }), Object.assign(document.createElement("small"), { textContent: i.text }));
        li.append(icon, text, Object.assign(document.createElement("em"), { textContent:i.kind }));
        return li;
      }));
      section.append(label, options); return section;
    }));
    if (!groups.length) list.append(Object.assign(document.createElement("li"), { className:"nx-palette-empty", role:"presentation", textContent:"Nada con ese nombre. Prueba con «Plane», «guía» o el nombre de una sección." }));
    this.select(0);
  },
  select(n) {
    const opts = $$("[role=option]", this.el);
    if (!opts.length) { this.active = -1; $("input",this.el).removeAttribute("aria-activedescendant"); return; }
    this.active = (n + opts.length) % opts.length;
    opts.forEach((o, i) => o.setAttribute("aria-selected", String(i === this.active)));
    $("input", this.el).setAttribute("aria-activedescendant", `nx-opt-${this.active}`);
    opts[this.active].scrollIntoView({ block: "nearest" });
  },
  async go(item) {
    if (!item) return;
    await this.close();
    if (item.action === "profile") $("[data-profile-open]:not([hidden])")?.click();
    else follow(item.href);
  },
  async open() {
    await (this.building ??= this.build());
    if (this.el.open) return;
    const input = $("input", this.el); input.value = "";
    this.el.showModal(); input.setAttribute("aria-expanded", "true"); this.render(""); input.focus();
    move($(".nx-palette-box", this.el), { opacity: [0, 1], transform: ["translateY(-8px) scale(0.98)", "none"] }, { duration: 180 });
  },
  async close() {
    if (!this.el?.open) return;
    await move($(".nx-palette-box", this.el), { opacity: [1, 0], transform: ["none", "translateY(-4px) scale(0.99)"] }, { duration: 120, fill: "forwards" });
    this.el.close(); $(".nx-palette-box", this.el).getAnimations().forEach(a => a.cancel());
  },
};
$("[data-nexo-shell]")?.addEventListener("nexo:session-ended", () => {
  if (!palette.el) return;
  palette.el.close(); palette.shown = [];
  $("#nx-results",palette.el).replaceChildren(); $("input",palette.el).removeAttribute("aria-activedescendant");
});
for (const b of $$("[data-palette-open]")) b.addEventListener("click", () => palette.open());
document.addEventListener("keydown", async e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && $("[data-palette-open]")) { e.preventDefault(); palette.open(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target.closest("input, textarea, select, [contenteditable], dialog")) return;
  if (e.key === "/" && $("[data-palette-open]")) { e.preventDefault(); palette.open(); return; }
  // Las páginas con atajos propios (data-key) los atienden en app.js.
  const n = Number(e.key);
  if (!Number.isInteger(n) || n < 1 || $("[data-key]")) return;
  const app = (await loadIndex()).filter(i => i.kind === "App")[n - 1];
  if (app) follow(app.href);
});

// Una vez, cuando el elemento se ve (el mapa de Aplicaciones se dibuja así).
const inView = (el, run, threshold) => { const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); run(); } }, { threshold }); io.observe(el); };

// --- Ilustraciones de Aplicaciones (public/art.js, con GSAP): se cuentan al verse y al pasar ------
const artRunner = $("[data-art-runner]");
if (artRunner && !still()) import(local(artRunner.dataset.artRunner)).then(m => m.start(artRunner)).catch(() => { delete document.documentElement.dataset.intro; });

// --- Índice de Aplicaciones: marca la app visible y se desliza hasta ella ------------------------
const index = $("[data-index]");
if (index) {
  const mark = $(".nx-index-mark", index), links = $$("a", index), targets = links.map(l => document.getElementById(l.hash.slice(1)));
  let current = null;
  const set = link => {
    if (link === current) return; current = link;
    links.forEach(l => l.toggleAttribute("aria-current", l === link));
    mark.style.opacity = link ? "1" : "0";
    if (!link) return;
    const to = { transform: `translateX(${link.offsetLeft}px)`, width: `${link.offsetWidth}px` };
    if (still()) Object.assign(mark.style, to); else mark.animate([to], { duration: 240, easing: EASE, fill: "forwards" });
    if (index.scrollWidth > index.clientWidth) index.scrollTo({ left: link.offsetLeft - 24, behavior: still() ? "auto" : "smooth" });
  };
  // La activa es la última sección cuyo principio ya ha pasado del primer tercio de la pantalla.
  const pick = () => {
    let hit = null;
    for (const [i, t] of targets.entries()) if (t && t.getBoundingClientRect().top < innerHeight * 0.35) hit = links[i];
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 1 && targets.at(-1)?.getBoundingClientRect().top < innerHeight) hit = links.at(-1);
    set(hit);
  };
  addEventListener("scroll", pick, { passive: true });
  const watch = new IntersectionObserver(pick, { threshold: [0, 0.25, 0.5, 1], rootMargin: "-20% 0px -50% 0px" });
  targets.forEach(t => t && watch.observe(t));
}

// --- Rutas del mapa: en el móvil se ven tres y las demás al pulsar (el CSS decide cuándo) ------------
for (const toggle of $$("[data-routes-toggle]")) {
  const list = document.getElementById(toggle.getAttribute("aria-controls")), label = toggle.textContent;
  toggle.addEventListener("click", () => {
    const open = !list.hasAttribute("data-open");
    list.toggleAttribute("data-open", open); toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Ver menos rutas" : label;
  });
}

// --- Mapa: se dibuja una vez al llegar y enseña el camino de cada ruta ---------------------------
const map = $("[data-map]");
if (map) {
  const svgs = $$("svg", map);
  inView(map, () => {
    if (still()) return;
    const svg = svgs.find(s => s.getBoundingClientRect().width > 0); if (!svg) return;
    const core = $(".dg-core", svg), c = core.getBBox(), cx = c.x + c.width / 2, cy = c.y + c.height / 2;
    // Primero Plane; después lo de alrededor, de dentro afuera; al final las flechas y sus notas.
    const nodes = $$(".dg-node", svg).map(n => { const b = n.getBBox(); return [n, Math.hypot(b.x + b.width / 2 - cx, b.y + b.height / 2 - cy)]; }).sort((a, b) => a[1] - b[1]).map(([n]) => n);
    move(core, { opacity: [0, 1], transform: ["scale(0.97)", "none"] }, { duration: 240 });
    move(nodes, { opacity: [0, 1], transform: ["scale(0.94)", "none"] }, { duration: 200, delay: i => 80 + i * 30 });
    $$(".dg-edge", svg).forEach((p, i) => {
      const delay = 300 + i * 30;
      if (p.classList.contains("dg-dashed")) return move(p, { opacity: [0, 1] }, { duration: 200, delay });
      const len = p.getTotalLength();
      p.animate([{ strokeDasharray: `${len}`, strokeDashoffset: `${len}`, opacity: 0 }, { strokeDasharray: `${len}`, strokeDashoffset: "0", opacity: 1 }], { duration: 260, delay, easing: EASE, fill: "backwards" });
    });
    move($$(".dg-note", svg), { opacity: [0, 1] }, { duration: 200, delay: 500 });
  }, 0.35);
  const pairs = path => path.slice(1).flatMap((to, i) => [`${path[i]}|${to}`, `${to}|${path[i]}`]);
  const trace = li => {
    const path = li ? JSON.parse(li.dataset.route) : null;
    for (const other of $$("[data-route]")) other.classList.toggle("is-on", other === li);
    map.toggleAttribute("data-tracing", Boolean(li));
    for (const svg of svgs) {
      const want = new Set(path ? pairs(path) : []);
      // Si el dibujo no tiene esa arista exacta, la ruta pasa por Plane (por ejemplo, MCP → Grapheus).
      if (path) for (const k of [...want]) { const [a, b] = k.split("|"); if (["Analysis", "Grapheus"].includes(b) && !$(`[data-edge="${CSS.escape(k)}"]`, svg)) want.add(`${a}|Plane`); }
      for (const e of $$("[data-edge]", svg)) e.classList.toggle("is-on", want.has(e.dataset.edge));
      for (const n of $$("[data-node]", svg)) n.classList.toggle("is-on", Boolean(path?.includes(n.dataset.node)));
    }
  };
  for (const li of $$("[data-route]")) { li.addEventListener("pointerenter", () => trace(li)); li.addEventListener("focusin", () => trace(li)); }
  const routes = $(".nx-routes");
  routes?.addEventListener("pointerleave", () => trace(null));
  routes?.addEventListener("focusout", e => { if (!routes.contains(e.relatedTarget)) trace(null); });
}

// --- Filtros de Guías y Noticias --------------------------------------------------------------
for (const group of $$("[data-filters]")) {
  const items = $$("[data-tool]");
  group.addEventListener("click", e => {
    const b = e.target.closest("[data-filter]"); if (!b) return;
    $$("[data-filter]", group).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    const f = b.dataset.filter, shown = [];
    for (const it of items) { const on = f === "all" || it.dataset.tool === f; it.hidden = !on; if (on) shown.push(it); }
    for (const week of $$(".nx-news-week")) week.hidden = !$$("[data-tool]", week).some(it => !it.hidden);
    const empty = $("[data-empty]"); if (empty) empty.hidden = shown.length > 0;
    move(shown, { opacity: [0, 1], transform: ["translateY(6px)", "none"] }, { duration: 200, delay: i => i * 30 });
  });
}

// --- Vídeos: se abren en grande con sus capítulos; nada se descarga hasta pulsar ------------------
const player = $(".nx-player");
if (player) {
  let videos;
  // Si la lista falla, no se guarda vacía: el siguiente clic la vuelve a pedir. Antes, un fallo de red dejaba el
  // reproductor sin vídeos hasta recargar la página (#112).
  const data = () => videos ??= fetch(new URL("guias/videos.json", base), { credentials: "same-origin" })
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .catch(() => { videos = undefined; return {}; });
  const video = $("video", player), list = $("[data-player-chapters]", player);
  const time = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  const open = async (id, at = 0) => {
    const v = (await data())[id]; if (!v) return;
    $("#player-title").textContent = v.title;
    if (video.dataset.id !== id) {
      video.dataset.id = id; video.poster = new URL(v.poster, base).href; video.src = new URL(v.src, base).href;
      video.replaceChildren(Object.assign(document.createElement("track"), { kind: "captions", srclang: "es", label: "Español", src: new URL(v.track, base).href, default: v.captions_burned !== true }));
      list.replaceChildren(...v.chapters.map(c => {
        const li = document.createElement("li"), b = Object.assign(document.createElement("button"), { type: "button" });
        b.dataset.at = c.at; b.append(Object.assign(document.createElement("span"), { textContent: time(c.at) }), c.title); li.append(b); return li;
      }));
    }
    player.showModal();
    move($(".nx-player-box", player), { opacity: [0, 1], transform: ["scale(0.97)", "none"] }, { duration: 220 });
    // Con preload="none" nada se descarga hasta aquí: play() arranca la carga y luego se salta al capítulo.
    if (video.readyState >= 1) video.currentTime = at; else if (at) video.addEventListener("loadedmetadata", () => { video.currentTime = at; }, { once: true });
    video.play().catch(() => {});
  };
  const close = async () => { video.pause(); await move($(".nx-player-box", player), { opacity: [1, 0], transform: ["none", "scale(0.98)"] }, { duration: 140, fill: "forwards" }); player.close(); $(".nx-player-box", player).getAnimations().forEach(a => a.cancel()); };
  document.addEventListener("click", e => { const b = e.target.closest("[data-play]"); if (b) open(b.dataset.play, Number(b.dataset.at ?? 0)); });
  list.addEventListener("click", e => { const b = e.target.closest("[data-at]"); if (b) { video.currentTime = Number(b.dataset.at); video.play().catch(() => {}); } });
  video.addEventListener("timeupdate", () => { let cur = null; for (const b of $$("[data-at]", list)) if (Number(b.dataset.at) <= video.currentTime) cur = b; $$("[data-at]", list).forEach(b => b.toggleAttribute("aria-current", b === cur)); });
  player.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); close(); } });
  player.addEventListener("click", e => { if (e.target === player || e.target.closest("[data-player-close]")) close(); });
  // Un enlace a #v-<id> (desde Aplicaciones) lleva a la ficha y la resalta un momento.
  const spot = () => { const card = location.hash.startsWith("#v-") && document.getElementById(location.hash.slice(1)); if (card) move(card, { boxShadow: ["0 0 0 3px #fbbe0a", "0 0 0 0 rgb(251 190 10 / 0)"] }, { duration: 1200, delay: 300 }); };
  addEventListener("hashchange", spot); spot();
}

// --- «Así funciona NEXO»: se oculta con su botón y se recuerda en este navegador ------------------
$("[data-intro-close]")?.addEventListener("click", async () => {
  const intro = $("[data-intro]");
  await move(intro, { opacity: [1, 0], height: [`${intro.offsetHeight}px`, "0px"], marginBottom: ["20px", "0px"] }, { duration: 240, fill: "forwards" });
  document.documentElement.dataset.asiFunciona = "oculto";
  try { localStorage.setItem("nexo:asi-funciona", "oculto"); } catch {}
  intro.getAnimations().forEach(a => a.cancel());
  const next = $("#dock-title"); next?.setAttribute("tabindex", "-1"); next?.focus({ preventScroll: true });
  toast("Oculto. El vídeo sigue en Guías.");
});

// --- Portada: la entrada animada (public/nexus.js, con GSAP). nexo-pre.js decide si toca --------
// Dura menos de 4 s (con tope duro) y acaba en la portada quieta. «Saltar», cualquier tecla o un clic la terminan
// al momento, también antes de que llegue GSAP; «Entrar» funciona desde el principio.
const nexus = $("[data-nexus]"), root = document.documentElement;
if (nexus && "entrada" in root.dataset) {
  const skip = $("[data-entrada-saltar]");
  let skipTo = null, done = false;
  const end = () => {
    if (done) return;
    done = true; skipTo?.();
    removeEventListener("keydown", end, true); removeEventListener("pointerdown", end, true);
    const focused = document.activeElement === skip;
    delete root.dataset.entrada;
    if (focused) $("[data-entrada-foco]")?.focus();
  };
  try { sessionStorage.setItem("oiksys:entrada", "vista"); } catch {}
  addEventListener("keydown", end, true); addEventListener("pointerdown", end, true);
  skip?.addEventListener("click", end);
  // Tope duro: a los 4,5 s de la navegación acaba, haya llegado o no la fuente o GSAP.
  setTimeout(end, Math.max(0, 4500 - performance.now()));
  // Si se pide movimiento reducido a mitad, se para y queda la portada quieta.
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", e => { if (e.matches) end(); });
  // Si se salta mientras GSAP carga, la línea de tiempo nace y va directa al final.
  import(local(nexus.dataset.nexusSrc)).then(m => done ? null : m.start(nexus, end, () => done))
    .then(s => { skipTo = s; if (done) s?.(); }).catch(end);
}

