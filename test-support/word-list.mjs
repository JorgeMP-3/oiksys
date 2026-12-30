// List interface copy under this installation, including the singular and plural branches of count functions.
// The test compares three independent imports, just like three installations in separate processes.
import frame from "../public/_frame/v1/es.js";
import work from "../public/_frame/v1/es-work.js";
import help from "../public/_frame/v1/es-help.js";
import webs from "../public/_frame/v1/es-webs.js";
import context from "../public/_frame/v1/es-context.js";
import requests from "../public/_frame/v1/es-requests.js";
import admin from "../public/_frame/v1/es-admin.js";
import profile from "../public/_frame/v1/es-profile.js";
import menu from "../src/person-menu.es.mjs";
import { agree, clientText, invited, phrase } from "../public/_frame/v1/client-words.js";
import { CLIENT_NOUN } from "../src/installation.mjs";
import { descriptor } from "../src/admin-settings.mjs";
import { MATRIX } from "../src/installation-roles.mjs";

// What /_shell/v1/marca.js gives the page of a module, and only to a company with a word of its own.
if (CLIENT_NOUN) globalThis.oiksysWords = { clientText, phrase, agree, invited };
const { default: reader } = await import("../deploy/server/way-out/es.mjs");
const { default: appointments } = await import("../deploy/appointments/server/es.mjs"), { default: adverts } = await import("../deploy/adverts/server/es.mjs"), { default: campaigns } = await import("../deploy/campaigns/server/es.mjs");

const phrases = {};
function collect(path, item) {
  if (typeof item === "function") {
    if (/\bclientes?\b/i.test(item.toString())) {
      const sample = { "frame.clients.clientTitle": "Luna", "frame.clients.plan.empty": "mayo" }[path];
      if (sample) collect(path, item(sample));
      else for (const n of [1, 2]) collect(path + "." + n, path.startsWith("admin.jev.result.") ? item(1, n) : item(n, 5));
    }
  // An address is not a phrase, and never has the word.
  } else if (typeof item === "string") { if (!item.startsWith("/")) phrases[path] = item; }
  else if (item && typeof item === "object") {
    for (const [key, value] of Object.entries(item)) collect(path ? path + "." + key : key, value);
  }
}
collect("", { frame, work, help, menu: menu(CLIENT_NOUN), webs, context, requests, admin, profile, appointments, campaigns, adverts, reader: reader.company,
  settings: Object.fromEntries(descriptor(MATRIX).map(({ key, label, help: why }) => [key.replaceAll(".", "_"), { label, help: why }])) });
phrases.userInput = frame.clients.clientTitle("Cliente Nuevo");
console.log(JSON.stringify(phrases));
