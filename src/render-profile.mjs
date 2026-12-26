// Mi perfil (/next/perfil/): how a person sees the application, what they can do in it and what is connected with their
// account. The build writes what the installation knows (its roles, its guides, its plugins); what depends on the person
// is read by profile.js. What a company without Plane does not have is not in the document.
import A from "../public/_frame/v1/es-admin.js";
import P from "../public/_frame/v1/es-profile.js";
import { sectionName } from "../public/_frame/v1/menu-model.js";
import { workDocument } from "./render-layout.mjs";
import { framed } from "./render-frame.mjs";
import { sourceLink } from "./source-link.mjs";
import { installationUrl } from "./plugins-manifest.mjs";
import { COMPANY_THEME, INSTALLATION } from "./installation.mjs";
import { withoutTools } from "./installation-roles.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A permission without a page of its own is called as in Administración.
const nameIn = (matrix) => (section) => A.pageNames[section.id] ?? sectionName(matrix, section);

/**
 * What each role of the team has in the installation's matrix, for reading: the rule of the menu (person-menu.mjs).
 * Administración is for the roles that administer, whatever the row says; a client has a page of their own and is not a
 * role to look at; a section that is still to come is not named.
 */
export function rolesOf(matrix) {
  const sections = matrix.sections.filter((section) => section.id !== "home" && section.status !== "soon"), name = nameIn(matrix);
  // The company can rename its client list after the build: it is resolved from the current catalogue. The whole team gets
  // this page, so it does not say which tools a role has.
  const nameOf = (id) => (id === "clients" ? id : id === "home" ? name(matrix.sections.find((one) => one.id === "home")) : sections.some((one) => one.id === id) ? name(sections.find((one) => one.id === id)) : null);
  return matrix.roles.filter((role) => role.id !== "client").map((role) => {
    const level = (id) => (id === "administration" ? (matrix.administrators?.includes(role.id) ? "full" : "none") : ["full", "partial"].includes(role.access?.[id]) ? role.access[id] : "none");
    const by = (wanted) => sections.filter((section) => level(section.id) === wanted);
    return { id: role.id, label: role.label, menu: [...new Set((withoutTools(role.menu) ?? []).map((id) => nameOf(id === "paid" ? "results" : id)).filter(Boolean))], full: by("full").map(name), partial: by("partial").map((section) => [name(section), role.partial?.[section.id] ?? ""]), none: by("none").map(name) };
  });
}

/**
 * @param {{ site: object, lockup: string, matrix?: object, plugins?: object, local?: boolean, guides?: boolean }} o
 *   plugins: what loadPlugins returns; local: a company without Plane; guides: whether the connection guides are built.
 */
export function profilePage({ site, lockup, matrix = { roles: [], sections: [] }, plugins = null, local = false, guides = true }) {
  const about = {
    local, themes: COMPANY_THEME ? ["oiksys", "company"] : null, roles: rolesOf(matrix), second: INSTALLATION.secondFactor ?? null,
    sections: matrix.sections.filter((section) => !["home", "administration"].includes(section.id) && section.status !== "soon").map((section) => [section.id, nameIn(matrix)(section)]),
    preferences: matrix.sections.filter((section) => section.preferences).map((section) => ({ id: section.id, icon: section.icon ?? section.id, name: sectionName(matrix, section), label: section.preferences.label, href: section.preferences.href })),
    guides: guides ? P.agent.guides.map(([href, title, text]) => ({ href: framed(href), title, text })) : null,
    plugins: guides && plugins ? { href: installationUrl(plugins.source), roles: Object.fromEntries(Object.entries(plugins.manifest.roles).map(([id, { install = [], pending = [] }]) => [id, { install, pending }])) } : null,
  };
  return workDocument({ site, lockup, current: "perfil", title: P.title, script: "/_frame/v1/profile.js", styles: ["/_frame/v1/profile.css"],
    main: `<div class="ok-app-root" data-ok-profile="${esc(JSON.stringify(about))}"></div>\n<template data-ok-source>${sourceLink()}</template>` });
}
