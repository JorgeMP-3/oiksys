import { esc, layout } from "./render.mjs";
import { INSTALLATION } from "./installation.mjs";
// The view /movil/ (#144): the way into the installed app. Two tabs below, like an app: Avisos (counters of
// nexo-avisos.v1 and notifications of Plane) and Cliente (a summary against oiksys-ads.v1). /movil.js paints
// everything; here there is only the structure, with the place reserved so that nothing jumps.
const PWA_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="{marca}"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">`;

const BELL = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>`;
const CHART = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>`;

export function movilPage({ logo }) {
  const wait = n => '<li class="nx-notice-wait" aria-hidden="true"></li>'.repeat(n);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>{marca} en el móvil · {company} {MARCA}</title><meta name="description" content="Tus avisos y el resumen de un cliente, en el móvil."><meta name="theme-color" content="#f5f5f4" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#1a1a1a" media="(prefers-color-scheme: dark)">${PWA_HEAD}<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml"><link rel="preload" href="/brand/rubik-latin-variable.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/nexo-theme.css"><link rel="stylesheet" href="/nexo-ui.css"><link rel="stylesheet" href="/movil.css"><script src="/nexo-pre.js"></script></head>
<body class="nexo-shell nx mv"><div class="mv-app" data-movil data-pending>
<header class="mv-top"><a class="logo" href="/" aria-label="{company} {MARCA}, inicio">${logo}</a><a class="nx-link-btn" href="/">Ir a Inicio</a><button class="nx-link-btn" type="button" data-logout>Salir</button></header>
<main class="mv-main">
<p class="mv-loading" role="status">Preparando tus avisos…</p>
<section class="mv-login" role="alert" hidden data-session-error><h1>Vuelve a entrar</h1><p>Tu sesión no está disponible.</p><a class="btn" href="/auth/login">Entrar con Plane</a></section>
<section class="mv-view" id="avisos" data-tab-view="avisos" aria-labelledby="mv-avisos-title">
<p class="nx-date" data-today-date></p><h1 id="mv-avisos-title">Avisos</h1>
<ul class="nx-notice-grid mv-notices" data-notice-list data-personal>${wait(2)}</ul>
<section class="nx-card nx-notifs mv-notifs" aria-labelledby="mv-notifs-title" data-notifs><div class="nx-brief-row"><h2 id="mv-notifs-title" class="nx-brief-title">Notificaciones <span class="nx-count" data-notif-count data-personal></span></h2><a class="more" data-notif-all hidden href="${esc(INSTALLATION.plane)}/">Ver en Plane</a></div><ul class="nx-notif-list" role="list" data-notif-list data-personal></ul></section>
<p class="nx-footnote">Aquí solo se avisa. Cada aviso te lleva a la herramienta donde se trabaja.</p>
</section>
<section class="mv-view" id="cliente" data-tab-view="cliente" hidden aria-labelledby="mv-client-title">
<h1 id="mv-client-title">Resumen de un cliente</h1>
<form class="mv-ads-form" data-ads-form><label>Cliente<select name="client" data-ads-client disabled><option value="">Cargando clientes…</option></select></label>
<fieldset class="mv-period"><legend class="nx-sr">Periodo</legend><label><input type="radio" name="period" value="last_7_days" checked><span>7 días</span></label><label><input type="radio" name="period" value="last_30_days"><span>30 días</span></label><label><input type="radio" name="period" value="month"><span>Este mes</span></label></fieldset></form>
<div class="mv-ads" data-ads aria-live="polite" data-personal><p class="shell-small" role="status" data-ads-status>Cargando…</p></div>
</section>
</main>
<nav class="mv-tabs" aria-label="Secciones"><a href="#avisos" data-tab="avisos" aria-current="page">${BELL}<span>Avisos</span><span class="mv-badge" data-tab-badge hidden></span></a><a href="#cliente" data-tab="cliente">${CHART}<span>Cliente</span></a></nav>
</div><script src="/movil.js" type="module"></script></body></html>`;
}

// The guide «Instala {marca} en tu móvil» (/guias/movil/): iPhone with Safari and Android with Chrome.
export function movilGuidePage({ apps, site, logo }) {
  const body = `<section class="band band-hero">
  <div class="wrap">
    <p class="crumbs"><a href="/guias/">Guías</a> <span aria-hidden="true">›</span> {marca} en el móvil</p>
    <span class="chip chip-yellow">En el móvil</span>
    <h1>Instala {marca} <em>en tu móvil</em>.</h1>
    <p>Queda como una app más, con su icono. Al abrirla ves tus avisos, tus notificaciones de Plane y el resumen de un cliente. Se instala en un minuto y no pasa por ninguna tienda.</p>
    <div class="actions"><a class="btn" href="/movil/">Abrir {marca} en el móvil</a></div>
  </div>
</section>
<section class="section soft">
  <div class="wrap">
    <div class="clients">
      <article class="card" id="iphone">
        <h2 class="h3">iPhone</h2>
        <ol class="steps">
          <li>Abre <b>Safari</b> y entra en <b>${esc(INSTALLATION.host)}/movil/</b> con tu cuenta.</li>
          <li>Pulsa el botón <b>Compartir</b> (el cuadrado con la flecha hacia arriba), abajo en el centro.</li>
          <li>Baja y elige <b>Añadir a pantalla de inicio</b>.</li>
          <li>Deja el nombre «{marca}» y pulsa <b>Añadir</b>.</li>
        </ol>
      </article>
      <article class="card" id="android">
        <h2 class="h3">Android</h2>
        <ol class="steps">
          <li>Abre <b>Chrome</b> y entra en <b>${esc(INSTALLATION.host)}/movil/</b> con tu cuenta.</li>
          <li>Pulsa el menú <b>⋮</b>, arriba a la derecha.</li>
          <li>Elige <b>Instalar aplicación</b> (o <b>Añadir a pantalla de inicio</b>, según la versión).</li>
          <li>Confirma con <b>Instalar</b>.</li>
        </ol>
      </article>
    </div>
    <div class="board board-one">
      <div class="board-col">
        <h2 class="h3">Lo que guarda en tu móvil</h2>
        <ul class="checks">
          <li>Solo el diseño de la app: estilos, scripts e iconos, para que abra rápido.</li>
          <li>Tus avisos y los datos de tus clientes se piden cada vez y no se guardan.</li>
          <li>Al pulsar <b>Salir</b>, se borra también lo guardado.</li>
        </ul>
      </div>
    </div>
  </div>
</section>`;
  return layout({ title: `{marca} en el móvil · ${site.title}`, body, logo, apps, site, active: "guias" });
}
