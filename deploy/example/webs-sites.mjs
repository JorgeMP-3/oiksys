// The invented websites that Webs shows in the example company: small pages of one style sheet, with a drawing of their
// own, that look different enough in each version to be worth comparing.
const car = (body, wheel, glass) => `<svg class="car" viewBox="0 0 926 272" role="img" aria-label="Dibujo de un coche"><path fill="${body}" d="M22 228C8 228 0 219 0 206v-30c0-34 26-55 62-62l136-24C262 34 336 0 424 0h118c84 0 150 34 214 93l106 18c40 8 64 33 64 66v29c0 14-9 22-23 22z"/><path fill="${glass}" d="M243 96C300 50 350 34 418 34h23v62zM470 34h70c68 0 114 24 156 64l-226-2z"/><g fill="${wheel}"><circle cx="212" cy="206" r="64"/><circle cx="728" cy="206" r="64"/></g><g fill="${body}"><circle cx="212" cy="206" r="28"/><circle cx="728" cy="206" r="28"/></g></svg>`;
const base = `*{box-sizing:border-box;margin:0}html{-webkit-text-size-adjust:100%}body{font:400 17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--ink);background:var(--paper)}
h1,h2,h3{line-height:1.02;letter-spacing:-.035em;font-weight:800;text-wrap:balance}h1{font-size:clamp(46px,8.4vw,120px)}h2{font-size:clamp(28px,3.6vw,48px)}h3{font-size:20px;letter-spacing:-.015em;line-height:1.2}
a{color:inherit}.wrap{max-width:1240px;margin:0 auto;padding:0 24px}header .wrap{display:flex;align-items:center;gap:28px;min-height:72px}header b{margin-right:auto;font-size:18px;letter-spacing:-.02em}header nav{display:flex;gap:22px;font-size:15px}header nav a{text-decoration:none}
.go{display:inline-block;padding:15px 26px;background:var(--strong);color:var(--on);font-weight:700;text-decoration:none}.car{display:block;width:100%;height:auto}.lead{max-width:34em;font-size:clamp(17px,1.5vw,21px)}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:32px}.three p{margin-top:8px}section{padding:72px 0}footer{padding:32px 0 48px;font-size:14px}input,select{display:block;width:100%;min-height:50px;margin-top:6px;padding:0 14px;border:1px solid var(--ink);background:#fff;color:var(--ink);font:inherit}label{display:block;font-weight:600}
@media(max-width:700px){section{padding:44px 0}.three{grid-template-columns:1fr;gap:24px}header .wrap{min-height:60px;gap:16px}}`;
const page = (title, css, body) => ({ html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="estilos.css"></head><body>${body}</body></html>`, css: base + css });

const BRISA = { ink: "#14302b", soft: "#dde9e6", strong: "#1c7a69" }, brisaCar = car(BRISA.strong, BRISA.ink, "#eef6f3");
const brisaCss = `:root{--ink:#14302b;--paper:#dde9e6;--strong:#14302b;--on:#fff}.facts{background:#fff}`;
const brisaFacts = `<section class="facts"><div class="wrap three"><div><h3>Cinco plazas de verdad</h3><p>Y 480 litros de maletero sin doblar ningún asiento.</p></div><div><h3>540 km entre cargas</h3><p>Diez minutos de carga rápida dan para 160 km más.</p></div><div><h3>Mantenimiento incluido</h3><p>Durante cuatro años, en cualquiera de nuestros talleres.</p></div></div></section>`;
const brisaFoot = `<footer><div class="wrap">Grupo Ejemplo Sur. <a href="condiciones.html">Condiciones de la oferta</a></div></footer>`;
const SITES = {
  "brisa-line": {
    v1: () => page("Brisa Line", brisaCss + `header nav a:last-child{border:1px solid;padding:8px 14px}.hero{padding:56px 0 64px}.hero .car{margin:40px 0 44px}@media(max-width:700px){header nav a:not(:last-child){display:none}}`,
      `<header><div class="wrap"><b>Grupo Ejemplo Sur</b><nav><a href="#">Modelos</a><a href="#">Ofertas</a><a href="#">Taller</a><a href="#">Noticias</a><a href="#">Empresa</a><a href="#">Entrada de clientes</a></nav></div></header>
<section class="hero"><div class="wrap"><p>Nuevo</p><h1>Brisa Line</h1>${brisaCar}<p class="lead">El Brisa Line llega para quien quiere un coche eléctrico sin renunciar a nada. Silencioso en la ciudad, cómodo en la carretera y con espacio para toda la familia. Diseñado para durar y pensado para el día a día, con todo lo que esperas de nosotros desde hace treinta años. Desde 239 € al mes con una entrada de 2.900 €.</p></div></section>${brisaFacts}
<section><div class="wrap"><h2>¿Quieres probarlo?</h2><p class="lead">Déjanos tus datos y te llamamos para darte día y hora.</p><p><a class="go" href="#">Pedir una prueba</a></p></div></section>${brisaFoot}`),
    v2: () => page("Brisa Line", brisaCss + `:root{--strong:#1c7a69}.hero{padding:40px 0 0}.hero .wrap{display:grid;grid-template-columns:1fr 1fr;gap:12px 48px;align-items:end}.price{justify-self:end;text-align:right}.price strong{display:block;font-size:clamp(64px,9vw,136px);line-height:.9;letter-spacing:-.05em;font-weight:800}.price small{font-size:.32em;letter-spacing:-.02em}.hero .car{grid-column:1/-1;margin-top:20px;transform:translateY(12%)}.hero .go{margin-top:22px}.facts{padding-top:104px}
@media(max-width:700px){.hero{padding-top:20px}.hero .wrap{grid-template-columns:1fr}.price{justify-self:start;text-align:left}.hero .price .go{position:fixed;z-index:2;inset:auto 16px 16px;margin:0;text-align:center}footer{padding-bottom:104px}}`,
      `<header><div class="wrap"><b>Grupo Ejemplo Sur</b><nav><a href="#">Dónde estamos</a></nav></div></header>
<section class="hero"><div class="wrap"><div><p>Nuevo</p><h1>Brisa Line</h1></div><div class="price"><strong>239<small> €/mes</small></strong><p>Entrega en enero. Entrada de 2.900 €</p><a class="go" href="#">Pide tu prueba</a></div>${brisaCar}</div></section>${brisaFacts}${brisaFoot}`),
  },
  "cita-taller": {
    v1: () => page("Cita de taller", `:root{--ink:#f4f1fb;--paper:#241f36;--strong:#b9a6ff;--on:#241f36}.steps{background:#2f2947}blockquote{margin:0;font-size:clamp(30px,4.6vw,64px);font-weight:800;line-height:1.05;letter-spacing:-.035em}cite{display:block;margin-top:18px;font:400 17px/1.4 system-ui;letter-spacing:0;opacity:.75}form{display:grid;gap:18px;max-width:520px;margin-top:28px}input{color:#241f36}.key{width:min(320px,60vw);margin-bottom:36px}`,
      `<header><div class="wrap"><b>Taller Concesionario Norte</b></div></header>
<section><div class="wrap"><svg class="key" viewBox="0 0 330 122" aria-hidden="true"><path fill="none" stroke="#b9a6ff" stroke-width="22" d="M330 61H119a49 49 0 1 1-98 0 49 49 0 0 1 98 0"/></svg><h1>Pide cita en el taller</h1><p class="lead">Tres pasos y te confirmamos la hora el mismo día.</p></div></section>
<section class="steps"><div class="wrap three"><div><h3>1. Tu coche</h3><p>La matrícula basta: buscamos nosotros la ficha.</p></div><div><h3>2. Qué necesita</h3><p>Revisión, neumáticos, frenos o lo que te preocupe.</p></div><div><h3>3. Cuándo</h3><p>Eliges día y te guardamos la hora.</p></div></div></section>
<section><div class="wrap"><blockquote>«Entré por el aceite. Me quedé por el trato.»<cite>Elena, clienta del taller desde 2019</cite></blockquote></div></section>
<section class="steps"><div class="wrap"><h2>Reserva</h2><form><label>Matrícula<input placeholder="0000 AAA"></label><label>Día<input placeholder="Martes por la tarde"></label><p><a class="go" href="#">Pedir cita</a></p></form></div></section>
<footer><div class="wrap">Concesionario Norte, taller oficial.</div></footer>`),
  },
};
const lumen = (extra, css = "") => page("Renting Lumen", `:root{--ink:#20252f;--paper:#f3f4ef;--strong:#20252f;--on:#fff}.hero{padding:0}.hero .wrap{display:grid;grid-template-columns:1fr 1.1fr;gap:0;max-width:none;padding:0}.hero .say{padding:88px 24px 88px max(24px,calc((100vw - 1192px)/2))}.hero .see{display:grid;align-items:center;overflow:hidden;background:#afbfe0}.hero .car{width:120%;margin-left:9%}.hero p{margin:22px 0 28px}@media(max-width:700px){.hero .wrap{grid-template-columns:1fr}.hero .say{padding:28px 24px 36px}.hero .see{padding:36px 0}}` + css,
  `<header><div class="wrap"><b>Motor Ejemplo</b><nav><a href="#">Empresas</a></nav></div></header><section class="hero"><div class="wrap"><div class="say"><h1>Lumen, todo incluido</h1><p class="lead">Renting para empresas. Seguro, taller y ruedas en una sola factura.</p><a class="go" href="#">Pedir oferta</a></div><div class="see">${car("#20252f", "#0d0e13", "#e2e7f5")}</div></div></section>${extra}<footer><div class="wrap">Motor Ejemplo, división de empresas.</div></footer>`);
SITES["renting-lumen"] = {
  v1: () => lumen(`<section class="calc"><div class="wrap"><h2>Calcula tu cuota</h2><div class="three"><label>Coches<input value="5"></label><label>Meses<input value="48"></label><label>Kilómetros al año<input value="20.000"></label></div><p class="big">312 € <small>al mes por coche</small></p></div></section>`,
    `.calc{background:#afbfe0}.calc .three{margin-top:28px}.big{margin-top:32px;font-size:clamp(48px,7vw,96px);font-weight:800;letter-spacing:-.04em;line-height:1}.big small{font-size:18px;letter-spacing:0;font-weight:500}`),
  v2: () => lumen(`<section><div class="wrap"><h2>Una factura. Cero sorpresas.</h2><div class="three list"><div><h3>Seguro a todo riesgo</h3><p>Sin franquicia y con coche de sustitución.</p></div><div><h3>Taller y ruedas</h3><p>Vamos a por el coche y lo devolvemos listo.</p></div><div><h3>Cambio a los tres años</h3><p>O te lo quedas al precio que fijamos hoy.</p></div></div></div></section>`,
    `.list{margin-top:36px}.list>div{padding-top:18px;border-top:3px solid var(--ink)}`),
};

/** The files of a version, as its tar.gz carries them. */
export function site(slug, label) {
  const { html, css } = SITES[slug][label]();
  return { "index.html": html, "estilos.css": css,
    ...(slug === "brisa-line" ? { "condiciones.html": page("Condiciones", "", `<header><div class="wrap"><b>Grupo Ejemplo Sur</b></div></header><section><div class="wrap"><h1>Condiciones</h1><p class="lead">Oferta para particulares hasta fin de enero, con 48 cuotas y 15.000 km al año. Sujeta a la aprobación de la financiera.</p><p><a href="index.html">Volver a Brisa Line</a></p></div></section>`).html } : {}) };
}
