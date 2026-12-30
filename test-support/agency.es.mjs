// The only entry page specific to the rehearsal. No script or external assets.
export const profiles = [
  ["admin", "Marta Roble", "Dueña", "Dirige la agencia y administra el equipo."],
  ["accounts", "Luis Lino", "Cuentas", "Atiende a los clientes, organiza citas y aprueba piezas."],
  ["studio", "Inés Prado", "Diseño", "Prepara las piezas y sube nuevas versiones."],
  ["paid", "Dani Olmo", "Anuncios", "Revisa el gasto y los resultados de las campañas."],
];

export function chooser(path) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Entrar · Agencia Tejado</title>
<style>
:root{color-scheme:light dark;--paper:#f5f6f9;--card:#fff;--line:#dce1e8;--ink:#17263a;--muted:#526177;--accent:#2456b8}
@media(prefers-color-scheme:dark){:root{--paper:#101720;--card:#192333;--line:#334053;--ink:#f4f7fb;--muted:#bbc7db;--accent:#9ebfff}}
body{margin:0;background:var(--paper);color:var(--ink);font:1rem/1.45 system-ui,sans-serif}
main{max-width:42rem;margin:auto;padding:clamp(1.5rem,9vh,6rem) 1rem 2rem}
p{margin:0;color:var(--muted)}
header{display:flex;align-items:center;gap:.6rem;font-weight:650}
svg{width:1.55rem;color:var(--accent)}
h1{font-size:clamp(1.6rem,5vw,2rem);line-height:1.2;letter-spacing:-.03em;margin:1.5rem 0 1rem}
nav{display:grid;grid-template-columns:repeat(2,1fr);gap:.8rem;margin-bottom:1.2rem}
a{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:.3rem .8rem;background:var(--card);border:1px solid var(--line);border-radius:1rem;color:inherit;text-decoration:none;padding:1.15rem}
a:hover,a:focus-visible{outline:2px solid var(--accent)}
b{background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);border-radius:50%;width:2.6rem;line-height:2.6rem;text-align:center}
strong,small{display:block}
small{font-size:.875rem;color:var(--accent);font-weight:550}
a p{grid-column:1/-1;margin-top:.3rem}
a p,footer{font-size:.93rem}
@media(max-width:38rem){main{padding-top:1.25rem}nav{grid-template-columns:1fr;gap:.6rem}a{padding:.85rem 1rem}a p{margin:0}h1{margin-top:1.2rem}}
</style></head>
<body><main><header><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.5"><path d="M2 12 12 3 22 12 M6 20v-7l6-5 6 5v7Z"/></svg>Agencia Tejado</header>
<h1>¿Con quién quieres entrar?</h1>
<nav>${profiles.map(([role, name, job, work]) => `<a href="${path}?rol=${role}">
<b aria-hidden="true">${name.split(" ").map(word => word[0]).join("")}</b><span><strong>${name}</strong><small>${job}</small></span>
<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m9 6 6 6-6 6"/></svg>
<p>${work}</p></a>`).join("")}</nav>
<footer><p>Agencia de prueba con datos inventados. Los cambios se borran al reiniciar.</p></footer>
</main></body></html>`;
}
