// Synthetic news for the preview of the new frame (frame-dev.mjs, ?noticias=ok|muchas|aviso|vacio). The build reads the
// news from GitHub with `gh` (content/news.json) and without them writes the empty page, so the harness never showed
// /next/noticias/ with data. This gives items of the same shape as content/news.json and puts the <main> that
// newsPage() renders for them into the page the BFF served; the rest of the document stays the build's.
import { readFile } from "node:fs/promises";
import { marcar } from "../src/marca.mjs";
import { newsPage } from "../src/render-frame.mjs";

const read = async (name) => JSON.parse(await readFile(new URL(`../content/${name}`, import.meta.url), "utf8"));
const item = (app, repo, tag, date, title, body) => ({ kind: app ? "novedad" : "aviso", app, repo: `empresa-ejemplo/${repo}`, tag, title, date, url: `https://github.com/empresa-ejemplo/${repo}/releases/tag/${tag}`, body });

// A few of each kind over three months: a long title, a body with a list, links, code and bold, one with no body.
const SOME = [
  item(null, "oiksys-app", "aviso-2026-11-10", "2026-11-10T08:30:00Z", "La interfaz nueva llega a todo el equipo el lunes: qué cambia, dónde está cada cosa y a quién preguntar si no encuentras algo",
    "El menú va ahora **por áreas de trabajo** y Inicio es tu panel.\n\n- Estudio y Paid Media agrupan sus aplicaciones.\n- El tema y el modo se eligen en Mi perfil.\n- Si echas algo en falta, dilo en [Incidencias](https://oiksys.example/next/incidencias/).\n\nLa guía completa está en [La interfaz nueva](https://oiksys.example/next/guias/interfaz/); el aspecto anterior sigue disponible unos días."),
  item("anuncios", "oiksys-app", "anuncios-2026.11.09", "2026-11-09T16:05:00Z", "Anuncios: «Para revisar hoy» y consejos de Claude y GPT",
    "## Novedades\n- El muro abre con los anuncios que Jev marca como caros o a vigilar.\n- Cada tarjeta lleva sus consejos, plegados.\n\n## Arreglos\n- El gasto por hora ya no cuenta dos veces la medianoche.\n- La exportación usa `;` como separador y la moneda de cada cuenta."),
  item("plane", "Plane-v2", "r1060", "2026-11-04T11:49:00Z", "Plane r1060", "Campos audiovisuales en las piezas de vídeo y un arreglo en el orden de los pasos. Detalle en las [notas de la versión](https://github.com/empresa-ejemplo/plane/releases/tag/r1060)."),
  item("crm", "oiksys-app", "crm-2026.10.28", "2026-10-28T09:12:00Z", "CRM: resultados de los concesionarios por fuente", "Una fila por fuente, sin sumar entre ellas.\n\nDirección de pruebas: https://oiksys.example/crm/?fuente=web&desde=2026-10-01&hasta=2026-10-28&comparar=periodo-anterior-equivalente"),
  item(null, "oiksys-app", "aviso-2026-10-14", "2026-10-14T09:00:00Z", "Las aplicaciones se mudan a oiksys.example", "Plane, el MCP y Vaultwarden pasan de `servidor-antiguo.org` a **oiksys.example**.\n\n- Plane: plane.oiksys.example\n- Vaultwarden: vault.oiksys.example. Cambia la URL del servidor en tus apps de Bitwarden.\n\nLas direcciones antiguas redirigirán durante un tiempo."),
  item("plane", "Plane-v2", "r1049", "2026-10-02T18:40:00Z", "Plane r1049", ""),
  item("anuncios", "oiksys-app", "anuncios-2026.09.30", "2026-09-30T07:55:00Z", "Anuncios: primera versión del muro", "- Cohortes en entrega, sin entrega y rechazados.\n- Cifras por moneda."),
];

// Forty over eight months, to see a long page: month headings, the filter with every kind and the scroll.
const MANY = Array.from({ length: 40 }, (_, i) => {
  const month = 11 - (i % 8), day = 1 + ((i * 7) % 27), app = [null, "plane", "anuncios", "crm", "tableros"][i % 5];
  const stamp = `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(8 + (i % 10)).padStart(2, "0")}:00:00Z`;
  return item(app, app === "plane" ? "Plane-v2" : "oiksys-app", `${app ?? "aviso"}-${i + 1}`, stamp, app ? `${app[0].toUpperCase() + app.slice(1)}: versión ${i + 1}` : `Aviso ${i + 1} de la casa`, i % 3 ? SOME[i % SOME.length].body : "");
});

// The house notice of the new interface as it is written (docs/avisos/), first of the page, to see the real text.
const notice = await readFile(new URL("../docs/avisos/2026-11-16-interfaz-nueva.md", import.meta.url), "utf8");
const NOTICE = item(null, "oiksys-app", "aviso-2026-11-16-interfaz-nueva", "2026-11-16T08:30:00Z", /^# (.+)\n/.exec(notice)[1], notice.slice(notice.indexOf("\n\n") + 2).trim());

export const NEWS_MODES = { ok: SOME, muchas: MANY, aviso: [NOTICE, ...SOME.slice(1)] };

/** The served /next/noticias/ with the news of `mode` in its <main>; an unknown mode (vacio) leaves the build's page. */
export async function withNews(html, mode, brand) {
  const items = NEWS_MODES[mode];
  // Who is not given the frame's page (the guest gets «Tu proyecto» at every address) keeps what the BFF answered.
  if (!items || !html.includes('<main class="ok-sheet"')) return html;
  const [site, apps] = await Promise.all([read("site.json"), read("apps.json")]);
  const main = (page) => { const start = page.indexOf('<main class="ok-sheet"'), end = page.indexOf("</main>", start); if (start < 0 || end < 0) throw new Error("frame-dev-news: no <main> of the frame"); return [start, end]; };
  const rendered = marcar(newsPage({ site, lockup: "", news: { items }, apps }), brand), [from, to] = main(rendered), [start, end] = main(html);
  return html.slice(0, start) + rendered.slice(from, to) + html.slice(end);
}
