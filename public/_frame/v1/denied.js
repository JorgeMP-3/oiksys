// OikSys frame v1 · «sin acceso» (/_shell/sin-acceso/<module>/) for a person who is using the new frame
// (docs/contracts/oiksys-frame-v1.md, «The stand-in pages»). The page is today's document: a guest sees it too,
// with the public header. Without the mark of the new frame this file asks for nothing and touches nothing. With
// it, where the frame is on and the person is of the team, the page gets the frame's rail from the bridge and, in
// the place of the v1 notice, a sheet with one sentence, who to ask and the way back.
// "ok:frame" is FRAME_MARK (shell.js) and "/next/" is PAGES.home: written here so that this page loads one file.
let marked = false;
try { marked = localStorage.getItem("ok:frame") === "next"; } catch { /* private mode */ }
if (marked) standIn().catch(() => { /* today's page stays */ });

async function standIn() {
  const body = document.body, main = document.querySelector("main"), header = document.querySelector("header");
  if (!main) return;
  const ask = (url, options) => fetch(url, { credentials: "same-origin", cache: "no-store", ...options });
  if (!(await ask("/next/", { method: "HEAD" })).ok) return;
  const session = await ask("/auth/session");
  const person = session.ok ? await session.json() : null;
  if (!person?.user || person.user.is_guest) return;
  const [{ default: T }, { el }, { bridge }] = await Promise.all([import("./es.js"), import("./dom.js"), import("./bridge.js")]);

  // The module's name is the first part of the title the build wrote («Anuncios · Sin acceso · …»).
  const t = T.standIn, [name, kind] = document.title.split(" · ");
  const heading = kind === "Sin acceso" && name ? t.denied.heading.replace("{name}", name) : t.denied.generic;
  const lines = t.denied.text.map((text) => el("p", { text }));
  // Hidden until the bridge is done: by then the frame's stylesheet is there, and it hides the v1 notice.
  const sheet = el("section", { class: "ok-sheet", "aria-labelledby": "ok-standin-title", hidden: true },
    el("div", { class: "ok-state" },
      el("h1", { class: "ok-outside-title", id: "ok-standin-title", text: heading }),
      ...lines,
      el("div", { class: "ok-standin-actions" }, el("a", { class: "ok-btn is-primary", href: "/next/", text: t.home }))));
  // The shape of a module page of the v1 shell, which is what the bridge knows: the host of the rail and its column.
  const host = el("div", { class: "ox-app", "data-oiksys-shell": true }), column = el("div", { class: "ox-main" });
  const css = el("link", { rel: "stylesheet", href: "/_shell/v1/shell.css" });
  const was = [body, main].map((node) => node.getAttribute("class"));
  const classes = (list) => [body, main].forEach((node, i) => (list[i] == null ? node.removeAttribute("class") : node.setAttribute("class", list[i])));
  document.head.append(css);
  classes([`${was[0] ?? ""} ox`.trim(), "ok ok-standin"]);
  header?.remove();
  main.prepend(sheet);
  host.append(column);
  body.prepend(host);
  column.append(main);
  try { await bridge(host); sheet.removeAttribute("hidden"); } catch (error) {
    // The bridge took back what it did; this takes back the rest, in the order the document had.
    sheet.remove();
    css.remove();
    classes(was);
    body.prepend(main);
    if (header) body.prepend(header);
    host.remove();
    throw error;
  }
  // Today's sentence is on the screen. If the BFF knows who administers, the sentence names them; if it does not
  // (an older BFF, no names, a failure), nothing changes and nothing is said.
  const { nameAdministrators } = await import("./admins-model.js");
  await nameAdministrators(lines[0], t.denied.named, T.admins, ask);
}
