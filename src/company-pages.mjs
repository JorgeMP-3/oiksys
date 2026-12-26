// The build is still the fallback for an untouched installation. Apply the
// presentation before inserting a person, a tool or any other live data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hashOfBytes } from "./asset-hash.mjs";
import { clientText, originalCopy } from "../public/_frame/v1/client-words.js";
import { coloursOf } from "../public/_frame/v1/company-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import { PROFILE_OPTIONS } from "./installation-roles.mjs";
import { rolesOf } from "./render-profile.mjs";
import { menuFoot } from "./person-menu.mjs";
import { glyph, writeFrame } from "./frame-person.mjs";
import T from "./es.mjs";

const escape = text => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const key = company => hashOfBytes(JSON.stringify([company.name, company.noun, company.colour, company.roles]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const colourPath = "/brand/company/colours.css";

export function companyCss(colour) {
  return Object.entries(coloursOf(colour)).map(([mode, values]) =>
    `:root[data-ok-theme][data-ok-mode="${mode}"] { ${Object.entries(values).map(([name, value]) => `--ok-${name}: ${value};`).join(" ")} }`
  ).join("\n");
}

function version(text, id) {
  // Include modulepreload, every transitive import and dynamic import.
  return text.replace(/((?:(?:\/_frame\/v1\/|\.\.?\/)[\w./-]+|\/profile-model)\.(?:js|css)\?v=[a-f0-9]+)(?=["'`])/g, "$1&c=" + id);
}

function copy(text, word) {
  return text.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>|<[^>]+>|[^<]+/g, (part, block) =>
    block ? part : part.startsWith("<")
      ? part.replace(/\b(aria-label|placeholder|title|alt|content)="([^"]*)"/g, (_, name, value) => `${name}="${word(value)}"`)
      : word(part));
}

/** A page to look at has no scripts, so it says which light it has: nothing in it can read the browser's. */
const still = (html, mode) => {
  const theme = html.includes('data-ok-theme-default="company"') ? "company" : "oiksys";
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<link rel="modulepreload"[^>]*>|<!--ok:data-->/g, "")
    .replace("<html ", `<html data-ok-theme="${theme}" data-ok-mode="${mode === "dark" ? "dark" : "light"}" `);
};
const withoutLinks = html => html.replace(/<a\b[^>]*>/g, tag => tag.replace(/\s+href="[^"]*"/g, ""));
/** The sign-in page, to look at. */
export const stillEntry = (html, mode) => withoutLinks(still(html, mode));

export function companyPages({ store, dist, matrix }) {
  const first = store.first, original = originalCopy(first.noun);
  // The pages carry the name they were built with. The site folder can have another since then.
  let built = { name: first.name, at: {} }, brandVersion;
  try {
    built = JSON.parse(readFileSync(join(dist, "_frame/v1/company-slots.json"), "utf8"));
    brandVersion = hashOfBytes(readFileSync(join(dist, "_frame/v1/company-brand.css")));
  }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const snapshots = new Map();

  function script(text, path, company) {
    if (path === "/_frame/v1/client-words.js")
      text = text.replace(/const CLIENT_NOUN = [^;]*;/, () => `const CLIENT_NOUN = ${JSON.stringify(company.noun)};`);
    if (path === "/_frame/v1/es.js")
      text = text.replace(/^const INSTALLATION_NAME = .*;$/m, () => `const INSTALLATION_NAME = ${JSON.stringify(company.name)};`);
    if (path === "/profile-model.js") {
      const roles = Object.fromEntries(Object.entries(company.roles).map(([id, role]) => [id, role.label]));
      const options = { ...PROFILE_OPTIONS, roles };
      text = text.replace(/^const PROFILE_OPTIONS = .*;$/m, () => `const PROFILE_OPTIONS = ${JSON.stringify(options)};`);
    }
    return version(text, key(company));
  }

  async function asset(path, bytes, id) {
    if (!/^[a-f0-9]{16}$/.test(id) || !(path === "/profile-model.js" || path.startsWith("/_frame/v1/") && path.endsWith(".js"))) return null;
    // A save between the document and its imports cannot mix two vocabularies.
    const snapshot = snapshots.get(id) ?? (await store.history(store.db)).map(row => store.project(row.company)).find(company => key(company) === id);
    return snapshot ? Buffer.from(script(bytes.toString(), path, snapshot)) : null;
  }

  function presentation(company) {
    if (!company) return null;
    const id = key(company), { name, colour, logo, noun } = company;
    const word = same(first.noun, noun) ? text => text : text => clientText(original(text), noun);
    const off = new Set(company.off);
    const chosen = colour !== first.colour;
    const link = chosen && colour ? `<link rel="stylesheet" href="${colourPath}?c=${colour.slice(1)}">` : "";
    const roles = matrix.roles.map(role => {
      const current = company.roles[role.id];
      return current ? { ...role, label: current.label, menu: current.menu ?? undefined } : role;
    });

    function template(text, path) {
      // Positions refer to UTF-16 offsets before any substitutions.
      for (const at of (built.at[path] ?? []).toReversed())
        text = text.slice(0, at) + "\0" + text.slice(at + built.name.length);
      text = copy(text, word).replaceAll("\0", () => escape(name));
      if (chosen) text = text.replace('data-ok-theme-default="company"', 'data-ok-theme-default="oiksys"');
      if (logo?.id !== "first") {
        const plate = logo ? `<img class="ok-company-logo" data-on="${logo.on}" src="${escape(logo.src)}" alt="${escape(name)}">`
          : `<div class="ok-inst"><span class="ok-inst-mark" aria-hidden="true"></span><span>${escape(name)}</span></div>`;
        text = text.replace(/(<div class="ok-entry-door">\s*)[\s\S]*?(?=<h2 class="ok-entry-h2">)/, (_, door) => door + plate);
      }
      if (text.includes("data-ok-profile=")) {
        const profile = rolesOf({ ...matrix, roles });
        text = text.replace(/data-ok-profile="([^"]*)"/, (_, encoded) => {
          const data = JSON.parse(encoded.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
          return `data-ok-profile="${escape(JSON.stringify({ ...data, roles: profile }))}"`;
        });
      }
      return version(text, id).replace("</head>", () =>
        `<link rel="stylesheet" href="/_frame/v1/company-brand.css?v=${brandVersion}&c=${id}">${link}</head>`);
    }

    function page(page, translate = word) {
      if (!page) return null;
      const { data, person } = page, role = company.roles[person.roleId];
      const label = item => item.id.startsWith("tool:") ? item : { ...item, label: translate(item.label), about: translate(item.about ?? "") };
      const visible = items => items.filter(item => !off.has(item.id)).map(label);
      data.catalogue = data.catalogue.map(group => ({ ...group, items: visible(group.items) }));
      if (role) person.role = role.label;
      // personMenu already applied the user's active view or the role default.
      page.menu = visible(page.menu);
      const stays = id => !off.has(id.replace(/^app:/, ""));
      data.blocks = data.blocks.filter(block => stays(block.id)).map(label);
      data.sources = data.sources.filter(source => stays(source) && !(source === "pieces" && off.has("studio"))
        && !(source === "signals" && off.has("results")));
      if (off.has("studio")) data.can = data.can.filter(action => action !== "approve");
      data.company = hashOfBytes(JSON.stringify(company));
      return page;
    }
    return { template, page, company, matrix: { ...matrix, roles },
      admin(body) {
        // Keep the access matrix, cached descriptors and all role IDs intact.
        const renamed = role => ({ ...role, label: company.roles[role.id ?? role.value]?.label ?? role.label });
        if (body.settings) return { ...body, settings: body.settings.map(setting => ({
          ...setting, label: word(setting.label), help: word(setting.help),
          ...(setting.type === "roles" && { options: setting.options.map(renamed) }),
        })) };
        return { ...body, roles: body.roles.map(renamed) };
      },
      frame(text) {
        const frame = JSON.parse(template(text, "/_frame/v1/frame.json"));
        if (link) frame.rail = link + frame.rail;
        return frame;
      },
      manifest(text) {
        const data = JSON.parse(text);
        return JSON.stringify({ ...data, name: name + " OikSys", short_name: name,
          description: data.description === built.name ? name : word(data.description) });
      },
    };
  }

  async function current() {
    const company = await store.current();
    if (company) {
      snapshots.set(key(company), company);
      if (snapshots.size > 20) snapshots.delete(snapshots.keys().next().value);
    }
    return presentation(company);
  }

  // Of a logo that is only being tried, the address of the draft.
  const tried = ({ id, company, bytes }) => bytes ? { ...company, logo: { ...company.logo, src: "/brand/company/preview.png?vista=" + id } } : company;

  // The sign-in page of a draft: the one place where the team sees the logo.
  const previewEntry = (html, draft, mode) => stillEntry(presentation(tried(draft)).template(html, "/next/entrada/index.html"), mode);

  // A draft is a static frame with sample rows, never a request as another
  // person. No executable page scripts, session data or navigable links.
  function preview(html, draft, role, mode) {
    const { company, people, entries } = draft;
    const model = people.find(person => person.role === role);
    if (!model) return null;
    const items = entries.filter(entry => model.may.includes(entry.id)).map(entry => ({ ...entry, href: "#" }));
    const menu = (company.roles[role].menu ?? model.may).map(id => items.find(entry => entry.id === id)).filter(Boolean);
    const show = presentation(company);
    const sample = show.page({ person: { roleId: role, name: T.companySample.person }, menu, foot: menuFoot(),
      data: { catalogue: [{ id: "pages", items }], blocks: [], sources: [], can: [] } }, text => clientText(text, company.noun));
    const rows = T.companySample.rows.map(row => `<li class="ok-row">
      <span class="ok-row-source">${glyph("task")}</span>
      <span class="ok-row-main"><b>${escape(clientText(row, company.noun))}</b></span></li>`).join("");
    const template = still(show.template(html, "/next/index.html"), mode)
      .replace('<div class="ok-app-root" data-ok-home></div>', () => `<div class="ok-list-area"><ul class="ok-rows">${rows}</ul></div>`);
    // Keep the frame's classes, hidden controls and current-page indicators.
    return withoutLinks(writeFrame(template, sample));
  }

  return { current, asset, preview, previewEntry,
    hidden(company, path) {
      return company?.off.some(id => {
        const href = id.startsWith("tool:") ? "/m/" + id.slice(5) + "/" : matrix.sections.find(s => s.id === id)?.href ?? PAGES[id];
        return href && (path === href.slice(0, -1) || path.startsWith(href));
      });
    },
  };
}
