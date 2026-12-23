import { esc, icon, layout } from "./render.mjs";
import { PLAYER, videoCard } from "./pages.mjs";
import { installationUrl } from "./plugins-manifest.mjs";

// Recomendaciones de aprendizaje, no permisos: se conservan los de cada herramienta.
export function welcomeForRole(role, { apps, guides, matrix, site }) {
  if (!role || role === "client" || !matrix.roles.some(r => r.id === role)) return { tools: [], videos: [] };
  const creators = ["admin", "management", "studio"].includes(role);
  const tools = apps.filter(app => ["admin", "management"].includes(role)
    || ["plane", "mcp"].includes(app.id) || app.audience?.roles?.includes(role)
    || (app.id === "webs" && matrix.roles.find(r => r.id === role)?.access.webs === "full")
    || (app.id === "issues" && site.issuesEnabled));
  if (creators) tools.push({ id: "github", name: "GitHub", tagline: role === "studio" ? "Copia el kit de diseño en tu Mac." : "Guarda cambios y pide revisión de las propuestas de web." });
  const categories = new Set(["nexo", ...tools.map(app => ({ issues: "incidencias", mcp: "conectores" })[app.id] ?? app.id)]);
  const videos = guides.guides.filter(g => g.video && categories.has(g.tool) && (creators || g.id !== "webs-publicar"));
  return { tools, videos };
}

export function welcomeBlock({ apps, guides, matrix, plugins, site, compact = false }) {
  const heading = compact ? 3 : 2;
  const templates = matrix.roles.filter(r => r.id !== "client").map(role => {
    const { tools, videos } = welcomeForRole(role.id, { apps, guides, matrix, site });
    const specialized = tools.find(app => ["anuncios", "crm"].includes(app.id));
    const featured = [videos.find(g => g.id === "nexo"), videos.find(g => g.id === "plane"),
      videos.find(g => g.tool === specialized?.id) ?? videos.find(g => g.id === "plane-piezas")].filter(Boolean);
    const entry = plugins.manifest.roles[role.id], install = installationUrl(plugins.source);
    const studio = role.id === "studio", later = studio ? entry.install.filter(id => id === "videos-explicativos") : [];
    const first = entry.install.filter(id => !later.includes(id));
    const toolsList = `<ul class="nx-explore nx-welcome-tools">${tools.map(app => `<li data-welcome-tool="${esc(app.id)}"><a href="${app.id === "github" ? studio ? `${install}#1-requisitos-y-copia-del-marketplace` : "/guias/#v-github-repo-rama" : app.id === "issues" ? "/incidencias/" : `/apps/${esc(app.id)}/`}">${icon(app.id === "github" ? "webs" : app.id)}<span><b>${esc(app.name)}</b><small>${esc(app.audience?.description ?? app.tagline)}</small></span></a></li>`).join("")}</ul>`;
    const pluginsList = `<p>Instala esto siguiendo <a class="more" href="${install}" target="_blank" rel="noopener noreferrer">las instrucciones de instalación</a>.</p>
${studio ? '<p data-welcome-requirements>Antes de empezar necesitas: invitación a GitHub (equipo diseno), tu cuenta de Claude y ser miembro del proyecto en Plane.</p>' : ""}
<ul class="nx-welcome-plugins">${first.map(id => `<li><a data-plugin-install="${esc(id)}" href="${install}" target="_blank" rel="noopener noreferrer">Instalar <strong>${esc(id)}</strong></a></li>`).join("")}${later.map(id => `<li data-plugin-deferred="${esc(id)}"><strong>${esc(id)}</strong><p>Para otro día: baja varios GB y tarda</p><a class="more" href="${install}" target="_blank" rel="noopener noreferrer">Ver instrucciones</a></li>`).join("")}</ul>
${entry.pending.length ? `<p class="shell-small">Próximamente en tu Mac</p><ul class="nx-welcome-plugins">${entry.pending.map(id => `<li data-plugin-pending="${esc(id)}">${esc(id)}</li>`).join("")}</ul>` : ""}`;
    const card = g => videoCard(g, guides.tools), intro = `<p class="shell-small">Tu rol: <strong>${esc(role.label)}</strong>. Cada herramienta conserva tus permisos.</p>`;
    if (compact) return `<template data-welcome-role="${esc(role.id)}">${intro}
<h${heading}>Herramientas para tu trabajo</h${heading}>${toolsList}
<h${heading}>Plugins en tu Mac</h${heading}>${pluginsList}
<h${heading}>Vídeos para empezar</h${heading}><div class="nx-vgrid">${featured.map(card).join("")}</div>
<p><a class="more" href="/bienvenida/">Ver tu bienvenida completa</a></p></template>`;
    // La página completa son tres pasos que se marcan; los demás vídeos del rol siguen aquí, plegados.
    const more = videos.filter(g => !featured.includes(g));
    const step = (id, n, title, body) => `<li class="nx-welcome-step" data-welcome-step="${id}"><div class="nx-step-head"><h2><span class="nx-step-n" aria-hidden="true">${n}</span>${title}</h2><button class="nx-step-done" type="button" data-step-done aria-pressed="false">Hecho</button></div>${body}</li>`;
    return `<template data-welcome-role="${esc(role.id)}">${intro}<p class="nx-steps-progress" data-steps-progress aria-live="polite"></p>
<ol class="nx-welcome-steps">${step("herramientas", 1, "Entra en tus herramientas", toolsList)}${step("plugins", 2, "Instala tus plugins", pluginsList)}${step("videos", 3, `Mira ${featured.length === 1 ? "tu vídeo" : `tus ${featured.length} vídeos`}`, `<div class="nx-vgrid">${featured.map(card).join("")}</div>`)}</ol>
${more.length ? `<details class="nx-more nx-welcome-more"><summary>Más vídeos para tu rol (${more.length})</summary><div class="nx-vgrid">${more.map(card).join("")}</div></details>` : ""}
<p><a class="more" href="/guias/">Todas las Guías</a></p></template>`;
  }).join("");
  return `<section class="nx-card nx-welcome" data-welcome${compact ? " data-welcome-compact" : ""} hidden aria-labelledby="welcome-title"><div class="nx-brief-row"><h${compact ? 2 : 1} id="welcome-title">Tu bienvenida</h${compact ? 2 : 1}>${compact ? '<button class="nx-link-btn" type="button" data-welcome-close aria-label="Ocultar tu bienvenida">Ocultar</button>' : ""}</div><div data-welcome-body></div>${templates}</section>`;
}

export function welcomePage(options) {
  const body = `<section class="section"><div class="wrap" data-welcome-page><p data-welcome-status role="status">Comprobando tu sesión…</p>${welcomeBlock(options)}</div></section>${PLAYER}`;
  return layout({ ...options, title: `Tu bienvenida · ${options.site.title}`, body }).replace("</body>", '<script src="/welcome.js" type="module"></script></body>');
}
