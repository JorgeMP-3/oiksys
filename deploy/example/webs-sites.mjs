// Self-contained previews for the three clients. Keep the demo URLs, version labels and inner pages.
const base = `*{box-sizing:border-box;margin:0}body{font:400 18px/1.45 Arial,sans-serif;background:var(--paper);color:var(--ink);-webkit-text-size-adjust:100%}
h1,h2{line-height:.98;letter-spacing:-.055em}h1{font-size:clamp(46px,7vw,122px)}h2{font-size:clamp(30px,4vw,62px)}
a{color:inherit}header,section,footer{padding:5vw}header,footer,.line{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header,footer{font-weight:bold;font-size:clamp(16px,1.4vw,23px);padding-block:26px}header{border-bottom:1px solid}footer{border-top:1px solid}
.go{display:inline-block;background:var(--ink);color:var(--paper);padding:16px 28px;font-weight:bold;text-decoration:none}
.line{border-top:1px solid;padding-block:22px;font-size:clamp(18px,2.2vw,34px)}section>*+*{margin-top:24px}.line+.line{margin:0}
main{display:grid;grid-template-columns:1fr 1fr;align-items:center}main svg{width:100%;height:auto;display:block}main p{font-size:clamp(18px,2vw,32px)}
@media(max-width:700px){section{padding-block:36px}header,footer{padding-block:18px}.go{text-align:center}main{grid-template-columns:1fr}}`;
const page = (title, body) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="estilos.css"></head><body>${body}</body></html>`;

const bay = `<svg viewBox="0 0 640 590" preserveAspectRatio="xMidYMid slice" role="img" aria-label="El sol se pone sobre la cala entre dos colinas">
<path fill="#ffc971" d="M0 0h640v590H0z"/><circle fill="#fff3bc" cx="389" cy="248" r="104"/>
<path fill="#f59042" d="M0 172L282 295L337 308L436 332H0Z"/><path fill="#d46842" d="M218 341L378 299L491 250L525 262L640 186V341Z"/>
<path fill="#337469" d="M0 330H640V590H0Z"/><path fill="#193e34" d="M0 222L173 277L299 382L0 366ZM640 293L504 322L460 353L640 349Z"/>
<g fill="none" stroke="#ffe8ae" stroke-width="4" stroke-linecap="round">${Array.from({ length: 28 }, (_,i) => `<path d="M${350+38*Math.sin(i*12)} ${338+i*7}h${35+i%7*10}"/>`).join("")}</g>
<path fill="#fff2ce" d="M277 397L271 468H229ZM284 393L288 468H326Z"/><path fill="#173e34" d="M216 474H332L315 485H240Z"/>
<path fill="#d65d35" fill-rule="evenodd" d="M0 0H640V590H0ZM75 590V302A245 245 0 0 1 565 302V590Z"/>
<path fill="#173e34" d="M65 590Q31 460 87 166Q141 433 102 590ZM118 590Q90 480 151 312Q174 496 144 590Z"/></svg>`;
function hotel(revised) {
  const title = "<p>Escapada de enero</p><h1>Salina</h1>";
  const offer = `<p>Dos noches para dos<br>con desayuno incluido.</p><a class="go" href="condiciones.html">Reservar por 239 € ↗</a>`;
  return {
    "estilos.css": base + `:root{--ink:#173e34;--paper:#fff2ce}header b{font-size:1.35em}h1{font:italic 400 clamp(86px,14vw,230px)/1 Georgia,serif;margin:0}
      .old{display:block;text-align:center}.old svg{max-width:680px;margin:auto}.go{font-size:clamp(19px,2vw,32px)}main+section{background:#ffdfaf}@media(max-width:700px){main:not(.old) section{padding-block:18px;display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:center}main:not(.old) p{margin-block:0;font-size:16px}main:not(.old) .go,main:not(.old) p:first-child{grid-column:1/-1;margin:0}main:not(.old) h1{font-size:66px}main:not(.old) svg{height:68vw}}`,
    "index.html": page("Escapada Salina", `<header><b>Hotel Cala Surna</b><a href="#estancia">La estancia ↓</a></header>
      ${revised ? `<main><section>${title}${offer}</section>${bay}</main>` : `<main class="old"><section>${title}</section>${bay}</main>`}
      <section id="estancia"><h2>Un fin de semana en la cala</h2><p class="line"><b>Viernes</b> Llegada desde las 15 h</p><p class="line"><b>Sábado</b> Desayuno en la terraza</p><p class="line"><b>Domingo</b> Salida a las 12 h</p></section>
      ${revised ? "" : `<section>${offer}</section>`}<footer>Hotel Cala Surna<a href="condiciones.html">Condiciones de la oferta ↗</a></footer>`),
    "condiciones.html": page("Reserva de la escapada Salina", `<header><b>Hotel Cala Surna</b><a href="index.html">Volver a Salina</a></header><section><h2>Condiciones</h2><p class="line"><b>Dos noches para dos</b>239 €</p><p>De viernes a domingo en enero, según disponibilidad. Incluye habitación doble y desayuno cada mañana. Confirma la reserva con recepción.</p></section>`),
  };
}
const optician = {
  "estilos.css": base + `:root{--paper:#ffaada;--ink:#340f31}blockquote{max-width:28em;font:italic 400 clamp(36px,5vw,82px)/1.08 Georgia,serif;letter-spacing:-.04em}main+section{background:#daf862}header b{font-size:1.4em}`,
  "index.html": page("Óptica Nortelia", `<header><b>Óptica Nortelia</b><a href="#citas">Pedir cita ↓</a></header>
    <main><section><h1>Tu vista,<br>al día.</h1><p>Reserva tu revisión visual.</p><blockquote>«Volví a ver cada hoja.»</blockquote><p>Elena, clienta desde 2019</p></section>
    <svg viewBox="0 0 640 520" role="img" aria-label="Gafas rojas con cristales de sol"><circle cx="320" cy="260" r="250" fill="#daf862"/><g transform="rotate(-12,320,260)" stroke="#e81b48" stroke-width="20" fill="#340f31">
    <path d="M267 245Q320 215 368 245"/><path id="lens" d="M40 190Q127 158 222 180T265 328Q88 460 40 190Z"/><use href="#lens" transform="translate(640 0) scale(-1 1)"/></g><path fill="#fff3de" d="M475 59Q475 146 545 146Q475 146 475 238Q475 146 406 146Q475 146 475 59"/></svg></main>
    <section id="citas"><h2>Horarios de revisión</h2><p class="line">De lunes a viernes <b>10 a 19 h</b></p><p class="line">Sábados <b>10 a 13 h</b></p></section>`),
};
function bakery(revised) {
  return {
    "estilos.css": base + `:root{--paper:#ffce55;--ink:#561c16}main+section{background:#fff3cd}h1{font-family:Georgia,serif}h1 i{color:#bb271d}header b{font-size:1.5em}section p{font-size:clamp(18px,2.1vw,38px)}`,
    "index.html": page("Desayunos de equipo", `<header><b>Panadería Calamiga</b><a href="#pedido">Pedir una caja</a></header>
      <main><section><h1>Buenos días,<br><i>equipo.</i></h1><p>Desayunos recién hechos para la oficina.</p><a class="go" href="#pedido">Pedir presupuesto</a></section>
      <svg viewBox="0 0 640 540" role="img" aria-label="Una taza de café recién hecho"><circle cx="310" cy="270" r="246" fill="#fff3cd"/><circle cx="310" cy="270" r="226" fill="none" stroke="#d33421" stroke-width="7"/>
      <g transform="rotate(-8,310,270)"><path fill="none" stroke="#561c16" stroke-linecap="round" stroke-width="10" d="M270 180C219 133 304 126 262 90M318 171C267 125 352 115 308 76M363 184C317 147 405 119 350 95"/><path stroke="#d33421" stroke-width="32" fill="none" d="M425 246Q557 217 490 313L410 348"/>
      <path d="M141 237H443Q443 416 293 416T141 237" fill="#d33421"/><ellipse cx="292" cy="237" rx="151" ry="33" fill="#d33421"/><ellipse cx="292" cy="239" rx="139" ry="24" fill="#561c16"/><path fill="#ffce55" d="M292 324C244 269 216 329 292 373C371 328 336 273 292 324"/></g></svg></main>
      <section>${revised ? '<h2>Dentro de la caja</h2><p class="line">Cruasanes de mantequilla</p><p class="line">Pan de masa madre y mermelada</p><p class="line">Café de filtro para compartir</p>' : '<h2>Calcula tu pedido</h2><p>4 desayunos × 8 € = 32 €</p>'}</section><footer id="pedido">Cuéntanos cuántos sois y dónde os lo llevamos. Repartimos de lunes a viernes de 8 a 11 h.</footer>`),
  };
}
export const site = (slug, label) => slug === "escapada-salina" ? hotel(label === "v2") : slug === "citas" ? optician : bakery(label === "v2");
