// Only a yes or no beside the card. The browser asks for the lines separately, with its own session.
import { isCompany } from "../public/_frame/v1/known-topics.js";
import { answerOf } from "./app-read-schema.mjs";
import { INSTALLED } from "./modules.mjs";

export async function messageBlocks(card, person, permissions, issue, fetchImpl) {
  const mail = INSTALLED.get("mail");
  if (!mail?.mail || !mail.manifest.interfaz.cliente || !card.contacts.some(one => one.email) || isCompany(card.client.name)) return [];
  try {
    const may = await permissions.snapshot(async tx => (await permissions.check(person, "mail", "leer", null, tx)).permitido
      && (await permissions.check(person, "clientes", "leer", card.client.id, tx)).permitido);
    if (!may) return [];
    const token = await issue(mail.id);
    const status = await answerOf(await fetchImpl("http://gateway-mail:8080/api/buzon/_key/connected", {
      headers: { "X-Oiksys-Identity": token }, redirect: "error", signal: AbortSignal.timeout(800),
    }));
    return status.connected === true ? [{ id: "messages", sources: [{ id: mail.id, name: mail.label, kind: "mail", endpoint: mail.manifest.interfaz.cliente }] }] : [];
  } catch { return []; }
}
