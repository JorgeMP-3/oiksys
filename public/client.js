import T from "/_frame/v1/es.js";
const PLANE = "https://plane.oiksys.example"/*installation.plane*/; // Written by the build from content/site.json.
const root = document.querySelector("[data-client-shell]");
const projects = root.querySelector("[data-client-projects]");
const status = root.querySelector("[data-client-status]");
const logout = root.querySelector("[data-logout]");
let session;

function clearSession() {
  session = null;
  projects.replaceChildren();
  status.textContent = "";
  logout.disabled = true;
  root.querySelector("[data-session-error]").hidden = false;
}

async function initialize() {
  try {
    const response = await fetch("/auth/session", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(65_000) });
    if (!response.ok) throw new Error("session_unavailable");
    session = await response.json();
    if (!session.authenticated || !session.workspace?.slug) throw new Error("session_unavailable");
    if (!session.user?.is_guest) { location.replace("/"); return; }
    // Clients switched off from the panel (#205): only the notice and the way out; no projects, guides or «Conectar
    // Plane» (#235). The BFF closes it too: this is only what is seen. Who has never entered through Plane and is not a
    // client in Administración is not a known client: the BFF lets them connect (plane_connectable), and Plane then
    // says whether they are team or client (#1436).
    const unclassified = session.client_access === false && session.plane_connected === false && session.plane_connectable === true;
    if (unclassified) {
      for (const node of root.querySelectorAll("#tu-proyecto, #guias, .shell-footer a")) node.hidden = true;
      projects.replaceChildren();
      root.querySelector("#projects-title").textContent = T.guestPage.finish.title;
      root.querySelector("[data-plane-connect-text]").textContent = T.guestPage.finish.text;
      root.querySelector("[data-plane-connect]").hidden = false;
      logout.disabled = false;
      return;
    }
    if (session.client_access === false) {
      for (const node of root.querySelectorAll("#tu-proyecto, #guias, [data-plane-connect], .shell-footer a")) node.hidden = true;
      projects.replaceChildren();
      root.querySelector("#projects-title").textContent = "Acceso no activo";
      status.textContent = "Tu acceso a {marca} no está activo ahora. Si lo necesitas, pídeselo a tu contacto en {company}. Tu cuenta de Plane sigue igual.";
      logout.disabled = false;
      return;
    }
    // Own login (#153): whoever signs in without ever having come through Plane arrives here; if they can, they connect
    // Plane.
    const connect = document.querySelector("[data-plane-connect]");
    if (connect) connect.hidden = !(session.plane_connected === false && session.plane_connectable === true);
  if(session.plane_autolink_attempted && connect) {
    connect.querySelector("[data-plane-connect-title]").textContent="No se ha podido conectar Plane";
    connect.querySelector("[data-plane-connect-text]").textContent="Has entrado en {marca}, pero no se ha podido conectar Plane. Puedes intentarlo de nuevo.";
  }

    const workspace = encodeURIComponent(session.workspace.slug);
    for (const project of session.user.projects) {
      const card = document.createElement("article");
      card.className = "nx-card";
      const title = document.createElement("h3");
      title.textContent = project.name || project.identifier;
      const link = document.createElement("a");
      link.className = "btn";
      link.href = `${PLANE}/${workspace}/projects/${encodeURIComponent(project.id)}/issues/`;
      link.textContent = "Abrir proyecto en Plane ↗";
      link.setAttribute("aria-label", `Abrir ${project.name || project.identifier} en Plane`);
      card.append(title, link);
      projects.append(card);
    }
    status.textContent = session.user.projects.length ? "" : "Todavía no tienes proyectos compartidos en Plane.";
    logout.disabled = false;
  } catch { clearSession(); }
}

logout.addEventListener("click", async () => {
  logout.disabled = true;
  try {
    const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store",
      signal: AbortSignal.timeout(65_000), headers: { "x-csrf-token": session.csrf_token } });
    if (!response.ok && response.status !== 401) throw new Error("logout_unavailable");
    clearSession();
    location.replace("/");
  } catch {
    logout.disabled = false;
    status.textContent = "No se pudo completar la salida. Vuelve a intentarlo.";
  }
});

window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
initialize();
