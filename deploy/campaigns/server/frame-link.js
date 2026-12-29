// The way back to Inicio when the frame's script cannot be loaded («A page of a module»,
// docs/contracts/oiksys-frame-v1.md). mount.js leaves its own link when it loads and cannot put the frame; if the
// script itself does not arrive, nothing would. The page's markup has the link, hidden, and this file, served by
// the module, shows it only then. The same file in every module that links the frame.
export function watchFrame(doc = document, load = (url) => import(url)) {
  const link = doc.querySelector("[data-frame-home]"), script = doc.querySelector('script[src$="/_frame/v1/mount.js"]');
  if (!link) return Promise.resolve(false);
  const show = () => { link.hidden = false; return true; };
  if (!script) return Promise.resolve(show());
  // The address of the tag, as the browser resolved it: a module is loaded once, so this asks for nothing again and
  // runs nothing twice; it only says whether the frame's script arrived.
  return load(script.src).then(() => false, show);
}

watchFrame();
