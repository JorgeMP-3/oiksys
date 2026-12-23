// Interaction layer of the portal: search box (Ctrl K), vignettes of Aplicaciones, live map, filters, videos of Guías
// and «Así funciona NEXO». No dependencies: the browser's native animations. Each animation answers to something and
// lasts 120–300 ms; with reduced motion nothing moves.
import { paletteGroups } from "./palette-model.js";
const base = new URL("./", import.meta.url);
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
// Keyframes in the style {opacity:[0,1], transform:[a,b]} → the browser's. Returns when it ends.
function frames(kf) {
  const length = Math.max(...Object.values(kf).map(v => Array.isArray(v) ? v.length : 1));
  return Array.from({ length }, (_, i) => Object.fromEntries(Object.entries(kf).map(([k, v]) => [k, Array.isArray(v) ? v[Math.min(i, v.length - 1)] : v])));
}
function move(targets, kf, { duration = 200, delay = 0, fill = "none" } = {}) {
  const list = (Array.isArray(targets) ? targets : [targets]).filter(Boolean);
  if (still()) return Promise.resolve();
  return Promise.all(list.map((el, i) => el.animate(frames(kf), { duration, delay: typeof delay === "function" ? delay(i) : delay, easing: EASE, fill }).finished.catch(() => {})));
}
// Paths of the portal with the base of the build (root or /nexo/); /issues/, /auth/ and Plane, as they are.
const local = href => /^\/(?!\/|issues\/|auth\/|api\/)/.test(href) ? new URL(href.slice(1), base).href : href;
const follow = href => { location.href = local(href); };

// --- Header: it separates from the content on scrolling down; the index and the anchors use its height ---
const top = $(".top");
if (top) {
  let ticking = false;
  const set = () => { top.classList.toggle("is-scrolled", scrollY > 8); ticking = false; };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(set); } }, { passive: true }); set();
  new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", `${top.offsetHeight}px`)).observe(top);
}

// --- Short-lived notices ---
function toast(text) {
  const box = $(".nx-toasts"); if (!box) return;
  const note = Object.assign(document.createElement("p"), { className: "nx-toast", textContent: text });
  box.append(note); move(note, { opacity: [0, 1], transform: ["translateY(12px)", "none"] }, { duration: 220 });
  setTimeout(async () => { await move(note, { opacity: [1, 0] }, { duration: 160, fill: "forwards" }); note.remove(); }, 2600);
}

// --- Search box (Ctrl K or «/») and keys 1–8 to open the apps ---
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
    // Esc is attended on keydown to close with an animation; the native cancel closes without it.
    this.el.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); this.close(); } });
    this.el.addEventListener("click", e => { if (e.target === this.el) this.close(); });
    this.el.addEventListener("close", () => input.setAttribute("aria-expanded", "false"));
  },
  render(q) {
    const list = $("#nx-results", this.el), header = $("[data-chrome]"), shell = $("[data-nexo-shell]");
    const ready = Boolean(header && $("[data-user-initial]", header)?.textContent) && !shell?.hasAttribute("data-session-pending") && ($("[data-session-error]", shell ?? document)?.hidden ?? true);
    // The role decides «hidden»; the closed menu of the phone only changes CSS and keeps its sections.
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
  // The pages with shortcuts of their own (data-key) attend them in app.js.
  const n = Number(e.key);
  if (!Number.isInteger(n) || n < 1 || $("[data-key]")) return;
  const app = (await loadIndex()).filter(i => i.kind === "App")[n - 1];
  if (app) follow(app.href);
});

// Once, when the element is seen (the map of Aplicaciones is drawn like this).
const inView = (el, run, threshold) => { const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); run(); } }, { threshold }); io.observe(el); };

// --- Illustrations of Aplicaciones (public/art.js, with GSAP): told on being seen and on passing over ---
const artRunner = $("[data-art-runner]");
if (artRunner && !still()) import(local(artRunner.dataset.artRunner)).then(m => m.start(artRunner)).catch(() => { delete document.documentElement.dataset.intro; });

// --- Index of Aplicaciones: it marks the app in view and slides to it ---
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
  // The active one is the last section whose start has already passed the first third of the screen.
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

// --- Routes of the map: on the phone three are seen and the others on pressing (the CSS decides when) ---
for (const toggle of $$("[data-routes-toggle]")) {
  const list = document.getElementById(toggle.getAttribute("aria-controls")), label = toggle.textContent;
  toggle.addEventListener("click", () => {
    const open = !list.hasAttribute("data-open");
    list.toggleAttribute("data-open", open); toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Ver menos rutas" : label;
  });
}

// --- Map: it is drawn once on arriving and shows the way of each route ---
const map = $("[data-map]");
if (map) {
  const svgs = $$("svg", map);
  inView(map, () => {
    if (still()) return;
    const svg = svgs.find(s => s.getBoundingClientRect().width > 0); if (!svg) return;
    const core = $(".dg-core", svg), c = core.getBBox(), cx = c.x + c.width / 2, cy = c.y + c.height / 2;
    // First Plane; then what is around it, from the inside out; at the end the arrows and their notes.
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
      // If the drawing does not have that exact edge, the route goes through Plane (for example, MCP → Grapheus).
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

// --- Filters of Guías and Noticias ---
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

// --- Videos: they open large with their chapters; nothing is downloaded until pressed ---
const player = $(".nx-player");
if (player) {
  let videos;
  // If the list fails, it is not saved empty: the next click asks for it again (#112).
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
    // With preload="none" nothing is downloaded until here: play() starts the load and then it jumps to the chapter.
    if (video.readyState >= 1) video.currentTime = at; else if (at) video.addEventListener("loadedmetadata", () => { video.currentTime = at; }, { once: true });
    video.play().catch(() => {});
  };
  const close = async () => { video.pause(); await move($(".nx-player-box", player), { opacity: [1, 0], transform: ["none", "scale(0.98)"] }, { duration: 140, fill: "forwards" }); player.close(); $(".nx-player-box", player).getAnimations().forEach(a => a.cancel()); };
  document.addEventListener("click", e => { const b = e.target.closest("[data-play]"); if (b) open(b.dataset.play, Number(b.dataset.at ?? 0)); });
  list.addEventListener("click", e => { const b = e.target.closest("[data-at]"); if (b) { video.currentTime = Number(b.dataset.at); video.play().catch(() => {}); } });
  video.addEventListener("timeupdate", () => { let cur = null; for (const b of $$("[data-at]", list)) if (Number(b.dataset.at) <= video.currentTime) cur = b; $$("[data-at]", list).forEach(b => b.toggleAttribute("aria-current", b === cur)); });
  player.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); close(); } });
  player.addEventListener("click", e => { if (e.target === player || e.target.closest("[data-player-close]")) close(); });
  // A link to #v-<id> (from Aplicaciones) leads to the card and highlights it for a moment.
  const spot = () => { const card = location.hash.startsWith("#v-") && document.getElementById(location.hash.slice(1)); if (card) move(card, { boxShadow: ["0 0 0 3px #fbbe0a", "0 0 0 0 rgb(251 190 10 / 0)"] }, { duration: 1200, delay: 300 }); };
  addEventListener("hashchange", spot); spot();
}

// --- «Así funciona NEXO»: hidden with its button and remembered in this browser ---
$("[data-intro-close]")?.addEventListener("click", async () => {
  const intro = $("[data-intro]");
  await move(intro, { opacity: [1, 0], height: [`${intro.offsetHeight}px`, "0px"], marginBottom: ["20px", "0px"] }, { duration: 240, fill: "forwards" });
  document.documentElement.dataset.asiFunciona = "oculto";
  try { localStorage.setItem("nexo:asi-funciona", "oculto"); } catch {}
  intro.getAnimations().forEach(a => a.cancel());
  const next = $("#dock-title"); next?.setAttribute("tabindex", "-1"); next?.focus({ preventScroll: true });
  toast("Oculto. El vídeo sigue en Guías.");
});

// --- Front page: the animated entrance (public/nexus.js, with GSAP). nexo-pre.js decides whether to run it ---
// It lasts less than 4 s (with a hard limit) and ends in the still front page. «Saltar», any key or a click end it at
// once, also before GSAP arrives; «Entrar» works from the start.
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
  // Hard limit: 4.5 s after the navigation it ends, whether the font or GSAP arrived or not.
  setTimeout(end, Math.max(0, 4500 - performance.now()));
  // If reduced motion is asked for halfway, it stops and the still front page stays.
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", e => { if (e.matches) end(); });
  // If it is skipped while GSAP loads, the timeline is born and goes straight to the end.
  import(local(nexus.dataset.nexusSrc)).then(m => done ? null : m.start(nexus, end, () => done))
    .then(s => { skipTo = s; if (done) s?.(); }).catch(end);
}

