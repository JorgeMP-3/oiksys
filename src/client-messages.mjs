// Only a yes or no beside the card. The browser asks for the lines separately, with its own session.
import { isCompany } from "../public/_frame/v1/known-topics.js";
import { answerOf } from "./app-read-schema.mjs";
import { INSTALLED } from "./modules.mjs";

async function connected(app, kind, person, client, permissions, issue, fetchImpl) {
  if (!app?.manifest.interfaz.cliente) return null;
  try {
    const may = await permissions.snapshot(async tx => (await permissions.check(person, app.id, "leer", null, tx)).permitido
      && (await permissions.check(person, "clientes", "leer", client, tx)).permitido);
    if (!may) return null;
    const token = await issue(app.id);
    const status = await answerOf(await fetchImpl(`http://gateway-${app.id}:8080/api/${app.path}/_key/connected`, {
      headers: { "X-Oiksys-Identity": token }, redirect: "error", signal: AbortSignal.timeout(800),
    }));
    return status.connected === true ? { id: app.id, name: app.label, kind, endpoint: app.manifest.interfaz.cliente } : null;
  } catch { return null; }
}

export async function messageBlocks(card, person, permissions, issue, fetchImpl) {
  if (!card.contacts.some(one => one.email) || isCompany(card.client.name)) return [];
  const mail = INSTALLED.get("mail"), slack = INSTALLED.get("slack");
  const sources = (await Promise.all([
    connected(mail?.mail && mail, "mail", person, card.client.id, permissions, issue, fetchImpl),
    connected(slack?.mcp && slack, "channel", person, card.client.id, permissions, issue, fetchImpl),
  ])).filter(Boolean);
  return sources.length ? [{ id: "messages", sources }] : [];
}
