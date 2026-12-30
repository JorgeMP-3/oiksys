import { tableBoxes } from "./dom.js";
import { startFrame } from "./shell.js";

// A link kept from the previous interface: there «Cómo se conecta» was a part of Aplicaciones (/aplicaciones/#conexiones) and
// here it is a page. The two addresses are PAGES.aplicaciones and PAGES.conexiones, written here so that this
// script, which several pages share, imports nothing more (tests/frame-pages.test.mjs keeps them equal to pages.js).
const moved = location.pathname === "/next/aplicaciones/" && location.hash === "#conexiones" ? "/next/conexiones/" : null;
if (moved) location.replace(moved);

// The person's session, or null when the frame could not start (it then says why in the page) or the page is leaving.
export const session = moved ? null : await startFrame();

// A sentence that says «ask who administers» (data-ok-admins-named: the same sentence with {who}) names them once the
// BFF says who they are; until then, and if it cannot, the general sentence stays. Only a page that has one loads the model.
// An owner gives the permission: where there is something for them
// (data-ok-own) they read that instead. Somebody else who administers knows the place, and may not give it to themselves
// (data-ok-admins-there): nobody is told to ask themselves.
const named = session && document.querySelector("[data-ok-admins-named]"), own = session?.user?.is_owner === true ? document.querySelectorAll("[data-ok-own]") : [];
if (own.length) {
  for (const node of own) node.hidden = false;
  named?.remove();
  for (const other of document.querySelectorAll(".ok-standin-actions .is-primary:not([data-ok-own])")) other.classList.remove("is-primary");
} else if (named?.dataset.okAdminsNamed) {
  const { okAdminsNamed: sentence, okAdminsThere: there } = named.dataset, me = session.user?.can_manage_roles === true ? session.user.display_name : null;
  Promise.all([import("./admins-model.js"), import("./es.js")])
    .then(([{ nameAdministrators }, { default: T }]) => nameAdministrators(named, (me !== null && there) || sentence, T.admins, undefined, me), () => {});
}

// A table written in the document («Cómo se conecta»): in its phone form its box is not a stop of the keyboard.
tableBoxes();
