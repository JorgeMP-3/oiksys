// The example's previews are small, self-contained sites, uploaded through the same endpoint as a person's files.
const base = `*{box-sizing:border-box;margin:0}body{font:400 18px/1.45 Arial,sans-serif;background:var(--paper);color:var(--ink);-webkit-text-size-adjust:100%}
h1,h2{line-height:.98;letter-spacing:-.06em}h1{font-size:clamp(54px,8vw,130px)}h2{font-size:clamp(32px,4vw,62px)}
a{color:inherit}header,section,footer{padding:5vw}header,footer,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
header,footer{font-weight:bold;font-size:clamp(15px,1.3vw,20px);padding-block:26px}header{border-bottom:2px solid}footer{border-top:2px solid}
.go{display:inline-block;background:var(--ink);color:var(--paper);padding:16px 28px;font-weight:bold;text-decoration:none}
.line{border-top:1px solid;padding-block:22px;font-size:clamp(18px,2.2vw,34px)}section>*+*{margin-top:24px}.line+.line{margin:0}
@media(max-width:700px){section{padding-block:36px}header,footer{padding-block:18px}.go{text-align:center}.line{flex-wrap:wrap}}`;
const page = (title, body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="estilos.css"></head><body>${body}</body></html>`;

// A two-ink festival poster. The first layout leads with the print, the second keeps the tickets beside it.
const print = `<svg viewBox="0 0 640 620" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
<path fill="#f3a5bd" d="M0 0h640v620H0z"/><circle fill="#fa4b21" cx="376" cy="228" r="189"/>
<path fill="#171c97" d="M0 108c144 86 199 296 382 282 121-9 196-116 258-227v457H0Z"/>
<g fill="none" stroke="#f3a5bd" stroke-width="7">${Array.from({ length: 16 }, (_, i) => `<path d="M-20 ${145 + i * 19}Q${105 + i * 8} ${232 + i * 27} 290 ${400 + i * 19}T670 ${220 + i * 28}"/>`).join("")}</g>
<path fill="#fffae8" d="M36 115q139 10 238 120Q370 95 619 81 454 125 312 278l-26 40-28-58Q161 148 36 115Z"/>
<path fill="#171c97" d="M24 50q75 4 131 53 53-51 152-74-103 43-151 112Q104 80 24 50Z"/></svg>`;
function festival(revised) {
  const title = "<p>Festival de artes gráficas</p><h1>Tinta</h1>";
  const tickets = `<p class="date">17 y 18 de abril<br>Pabellón del Río</p><a class="go" href="entradas.html">Entradas · 18 € &nbsp; ↗</a>`;
  return {
    "estilos.css": base + `:root{--ink:#171c97;--paper:#fffae8}header b{font-size:1.35em;letter-spacing:-.055em}header a{text-decoration:none}
    main{display:grid;grid-template-columns:1fr 1fr;border-bottom:2px solid}main section{align-self:center;font-weight:bold;font-size:clamp(18px,2.3vw,38px)}main svg{width:100%;height:100%;min-height:0}h1{font-size:clamp(130px,17vw,310px);margin:0 0 0 -.045em;letter-spacing:-.09em}
    .date{font-size:clamp(24px,3vw,60px);letter-spacing:-.045em;line-height:1.08}.go{font-size:clamp(19px,1.85vw,38px)}.old{display:block;text-align:center}.old svg{display:block;height:38vw}
    @media(max-width:700px){main{grid-template-columns:1fr}main section{padding-block:26px}.date{margin-top:16px}.go{width:100%}.old svg{height:64vw}}`,
    "index.html": page("Tinta", `<header><b>Tinta® 07</b><a href="#programa">Programa ↓</a></header>
    ${revised ? `<main><section>${title}${tickets}</section>${print}</main>` : `<main class="old"><section>${title}</section>${print}</main>`}
    <section id="programa"><h2>Programa</h2><p class="line"><b>Serigrafía en directo</b> Sábado · 11 h</p><p class="line"><b>Feria de autoedición</b> Sábado · 16 h</p><p class="line"><b>Grabado en madera</b> Domingo · 10 h</p></section>
    ${revised ? "" : `<section>${tickets}</section>`}<footer>Tinta · Séptima edición<a href="entradas.html">Entradas ↗</a></footer>`),
    "entradas.html": page("Entradas de Tinta", `<header><b>Tinta® 07</b><a href="index.html">Volver</a></header><section><h2>Entradas</h2><p class="line"><b>Abono de dos días</b>18 €</p><p>El abono incluye todos los talleres y la feria. Recógelo en la taquilla del pabellón.</p></section>`),
  };
}
const classes = {
  "estilos.css": base + `:root{--paper:#53251c;--ink:#ffd0ad}h1{font-family:Georgia,serif;font-weight:400}blockquote{max-width:28em;font-size:clamp(22px,3vw,54px);line-height:1.15}section+section{background:var(--ink);color:var(--paper)}`,
  "index.html": page("Forma", `<header><b>Forma. Estudio de cerámica</b><a href="#grupos">Grupos</a></header>
  <section><h1>Aprende a<br>modelar el barro</h1><p>Torno y modelado a mano en grupos de seis.</p><blockquote>«Pensé que me llevaría una taza. Me llevé toda una vajilla.»</blockquote><p>Elena, alumna del curso de otoño</p></section>
  <section id="grupos"><h2>Horarios</h2><p class="line">Iniciación <b>Martes · 18 h</b></p><p class="line">Torno <b>Jueves · 19 h</b></p></section>`),
};
function offices(revised) {
  return {
    "estilos.css": base + `:root{--paper:#e2edda;--ink:#143329}section+section{background:#fff}h1{max-width:9em}section p{font-size:clamp(18px,2.1vw,38px)}`,
    "index.html": page("Oficinas Lumen", `<header><b>Lumen</b><a href="#visita">Pedir visita</a></header>
    <section><h1>Un espacio para tu equipo.</h1><p>Oficinas compartidas junto al parque.</p><a class="go" href="#visita">Pedir visita</a></section>
    <section>${revised ? '<h2>Incluido con tu oficina</h2><p class="line">Sala de reuniones</p><p class="line">Acceso las 24 horas</p><p class="line">Cocina y terraza</p>' : '<h2>Calcula tu cuota</h2><p>4 puestos × 150 € = 600 € al mes</p>'}</section><footer id="visita">Visítanos de lunes a viernes de 9 a 18 h.</footer>`),
  };
}

export const site = (slug, label) => slug === "festival-tinta" ? festival(label === "v2") : slug === "ceramica" ? classes : offices(label === "v2");
