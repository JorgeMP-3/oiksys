// The module rechecks each action; hide the link on any unavailable or ambiguous response.
const messages = { es: { agents: "Agentes" } };
const actions = ["crear", "contexto", "administrar"];
let requestGeneration = 0;

export async function canOpenAgents(fetcher = fetch) {
  try {
    const response = await fetcher("/api/agentes/v2/catalogue", { credentials: "same-origin", cache: "no-store" });
    // An answer nobody reads keeps its connection open: it is let go.
    if (!response.ok) response.body?.cancel().catch(() => {});
    if (!response.ok) return false;
    const data = await response.json();
    if (!data || typeof data.actions !== "object" || data.actions === null ||
        !actions.every(action => typeof data.actions[action] === "boolean")) return false;
    return actions.some(action => data.actions[action]);
  } catch {
    return false;
  }
}

export async function updateAgentLink(doc = document, fetcher = fetch) {
  const link = doc.querySelector("[data-agent-link]");
  if (!link) return;
  const generation = ++requestGeneration;
  link.hidden = true;
  const lang = doc.documentElement.lang?.split("-")[0] || "es";
  link.textContent = (messages[lang] || messages.es).agents;
  const allowed = await canOpenAgents(fetcher);
  if (generation !== requestGeneration) return;
  // The page is written without the address: a link that leads nowhere is not there, not even hidden.
  if (allowed) link.href = "/agentes/";
  link.hidden = !allowed;
}

if (typeof document !== "undefined") {
  updateAgentLink();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) updateAgentLink(); });
}
