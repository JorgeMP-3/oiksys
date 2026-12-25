import { esc } from "./render.mjs";
import { sourceLink } from "./source-link.mjs";

export function clientPage({ logo, guides }) {
  // The public card of Plane explains reading; the guides about managing are internal.
  const planeGuides = guides.guides.filter(guide => guide.id === "plane" && guide.tool === "plane");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tu proyecto · {company} {marca}</title><meta name="description" content="Tus proyectos en Plane y las guías para empezar."><link rel="icon" href="/brand/favicon.svg"><link rel="preload" href="/brand/rubik-latin-variable.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/nexo-theme.css"><link rel="stylesheet" href="/nexo-ui.css"></head>
<body class="nexo-shell nx"><div class="shell-layout" data-client-shell>
<header class="top nx-shell-top"><div class="wrap top-row"><a class="logo" href="/tu-proyecto/" aria-label="{company} {marca}, inicio">${logo}</a><nav class="nav" aria-label="Portal"><a href="/tu-proyecto/">Inicio</a><a href="#tu-proyecto" aria-current="page">Tu proyecto</a></nav><button class="nx-link-btn" data-logout disabled>Salir de {marca}</button></div></header>
<main class="shell-content"><div class="wrap"><section id="tu-proyecto" class="shell-intro"><span class="chip">Bienvenido a {marca}</span><h1>Tu proyecto</h1><p>Este es tu punto de entrada. Abre tu proyecto en Plane para seguir el trabajo y compartir tus comentarios.</p></section>
<section aria-labelledby="projects-title"><h2 id="projects-title">Tus proyectos</h2><p role="status" data-client-status>Cargando tus proyectos…</p><div class="shell-work-grid" data-client-projects></div></section>
<section id="guias" aria-labelledby="guides-title"><h2 id="guides-title">Guías de Plane</h2><div class="shell-work-grid">${planeGuides.map(guide => `<article class="nx-card"><h3>${esc(guide.title)}</h3><p>${esc(guide.text)}</p><ul>${guide.script.map(step => `<li>${esc(step)}</li>`).join("")}</ul></article>`).join("")}</div></section>
<section class="shell-session-error" role="alert" hidden data-session-error><h2>Vuelve a entrar</h2><p>Tu sesión no está disponible.</p><a class="btn" href="/auth/login">Entrar con Plane</a></section><div class="shell-view-notice" hidden data-plane-connect><h2 data-plane-connect-title>Conecta tu cuenta de Plane</h2><p data-plane-connect-text>Has entrado con tu cuenta de {marca}. Lo que vive en Plane necesita que la conectes una vez: después vuelves aquí.</p><a class="btn" href="/auth/plane/connect" data-plane-connect-link>Conectar Plane</a></div></div></main>
<footer class="shell-footer"><div class="wrap"><span>{COMPANY} {MARCA}</span>${sourceLink()}<a href="#guias">Guías de Plane</a></div></footer></div><script src="/client.js" type="module"></script></body></html>`;
}
