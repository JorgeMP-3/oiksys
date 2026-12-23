// The tools of the team in the usual menu (group «Herramientas» of the bar), without changing anything else: a link for
// each tool this person may use, with the look of the others. The BFF decides it (GET /api/herramientas/v1); off (404),
// with no session or with a failure, nothing is added.
export async function herramientasEnMenu(barra) {
  const grupo = barra?.querySelector('nav[aria-label="Herramientas"]');
  if (!grupo || grupo.querySelector("[data-herramienta]")) return;
  let lista;
  try {
    const r = await fetch("/api/herramientas/v1", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return;
    lista = (await r.json())?.herramientas;
  } catch { return; }
  if (!Array.isArray(lista)) return;
  const icono = barra.querySelector('a[href="/aplicaciones/"] svg');
  for (const h of lista) {
    if (typeof h?.ruta !== "string" || !/^\/m\/[a-z][a-z0-9-]{1,30}[a-z0-9]\/$/.test(h.ruta) || typeof h.titulo !== "string") continue;
    const a = document.createElement("a");
    a.href = h.ruta; a.title = h.titulo; a.dataset.herramienta = h.nombre;
    if (location.pathname.startsWith(h.ruta)) a.setAttribute("aria-current", "page");
    if (icono) a.append(icono.cloneNode(true));
    a.append(Object.assign(document.createElement("span"), { textContent: h.titulo }));
    grupo.append(a);
  }
}
