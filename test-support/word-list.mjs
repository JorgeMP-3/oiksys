// List interface copy under this installation, including the singular and plural branches of count functions.
// The test compares three independent imports, just like three installations in separate processes.
import frame from "../public/_frame/v1/es.js";
import work from "../public/_frame/v1/es-work.js";
import admin from "../public/_frame/v1/es-admin.js";
import pieces from "../public/_frame/v1/es-pieces.js";
import plan from "../public/_frame/v1/es-plan.js";
import results from "../public/_frame/v1/es-results.js";
import webs from "../public/_frame/v1/es-webs.js";
import menu from "../src/person-menu.es.mjs";
import administration from "../modulos/equipo/web/es.js";
import { catalogue } from "../public/_frame/v1/client-words.js";

const phrases = {};
function collect(path, item) {
  if (typeof item === "function") {
    if (/\bclientes?\b/i.test(item.toString())) {
      const sample = { "frame.permissions.clientsOf": "Citas", "frame.clients.clientTitle": "Luna", "frame.clients.plan.empty": "mayo", "plan.empty": "mayo", "work.todo.unable": "Elia" }[path];
      if (sample) collect(path, item(sample));
      else for (const n of [1, 2]) collect(path + "." + n, path.startsWith("admin.jev.result.") ? item(1, n) : item(n, 5));
    }
  } else if (typeof item === "string") phrases[path] = item;
  else if (item && typeof item === "object") {
    for (const [key, value] of Object.entries(item)) collect(path ? path + "." + key : key, value);
  }
}
collect("", { frame, work, menu, admin, pieces, plan, results, webs, administration: catalogue(administration) });
phrases.userInput = frame.clients.clientTitle("Cliente Nuevo");
console.log(JSON.stringify(phrases));
