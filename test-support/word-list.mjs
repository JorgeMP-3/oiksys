// List interface copy under this installation, including the singular and plural branches of count functions.
// The test compares three independent imports, just like three installations in separate processes.
import frame from "../public/_frame/v1/es.js";
import work from "../public/_frame/v1/es-work.js";
import help from "../public/_frame/v1/es-help.js";
import pieces from "../public/_frame/v1/es-pieces.js";
import menu from "../src/person-menu.es.mjs";

const phrases = {};
function collect(path, item) {
  if (typeof item === "function") {
    if (/\bclientes?\b/i.test(item.toString())) {
      const sample = { "frame.permissions.clientsOf": "Citas", "frame.clients.clientTitle": "Luna", "frame.clients.plan.empty": "mayo" }[path];
      if (sample) collect(path, item(sample));
      else for (const n of [1, 2]) collect(path + "." + n, item(n, 5));
    }
  } else if (typeof item === "string") phrases[path] = item;
  else if (item && typeof item === "object") {
    for (const [key, value] of Object.entries(item)) collect(path ? path + "." + key : key, value);
  }
}
collect("", { frame, work, help, pieces, menu });
phrases.userInput = frame.clients.clientTitle("Cliente Nuevo");
console.log(JSON.stringify(phrases));
