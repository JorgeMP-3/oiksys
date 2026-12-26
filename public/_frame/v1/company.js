// OikSys frame v1 · «Tu empresa»: what a company makes its own without programming. What it remembers is in company-state.js
// and what is right in company-model.js; company-view.js draws it. Only who administers gets in: the server says so.
import { ask } from "./session.js";
import { band, drafts, read, send, startFrame, T as W } from "./work-frame.js";
import { createCompany } from "./company-state.js";
import { mountCompany } from "./company-view.js";
import T from "./es-company.js";

startFrame();
const at = (query) => location.pathname + query;

/** The company has changed: the menu, the name and the colour of this page are written again by the server, in their place. */
async function redraw() {
  const page = await ask(location.href).then((answer) => (answer.ok ? answer.text() : null), () => null);
  if (!page) return;
  const fresh = new DOMParser().parseFromString(page, "text/html"), colour = (from) => from.querySelector('link[href*="colours.css"]');
  for (const part of [".ok-brand", ".ok-menu", ".ok-bar", ".ok-who-name"]) {
    const now = document.querySelectorAll(part);
    fresh.querySelectorAll(part).forEach((node, i) => now[i]?.replaceWith(document.importNode(node, true)));
  }
  const box = "[data-ok-search-input]", words = fresh.querySelector(box);
  for (const name of ["placeholder", "aria-label"]) if (words) document.querySelector(box)?.setAttribute(name, words.getAttribute(name));
  colour(document)?.remove();
  const link = colour(fresh);
  if (link) document.head.append(document.importNode(link, true));
  document.documentElement.dataset.okThemeDefault = fresh.documentElement.dataset.okThemeDefault;
  globalThis.oiksysTheme?.set();
}
const company = createCompany({ read, send, drafts, saved: redraw, address: { search: () => location.search, push: (query) => history.pushState(null, "", at(query)) } });

const top = band({ onView: company.go, onAction: company.save, onBack: () => company.looking(false) });
const action = document.querySelector("[data-ok-action]"), name = action.querySelector("span");
function show() {
  const { kind, view, looking, saving, server } = company.state();
  // In the example nothing is kept, and it is marked as what does not exist yet. In an installation it is.
  name.classList.toggle("ok-needs", server?.trial === true);
  top.view(view);
  top.offer(kind === "ready");
  top.open(looking);
  action.disabled = saving || !company.parts().length;
  name.textContent = saving ? T.saving : T.save;
}
company.subscribe(show);
show();
addEventListener("popstate", company.moved);
document.title = `${T.title} · OikSys`;
mountCompany(document.querySelector("[data-ok-company]"), { company, needs: W.needs });
company.start();
