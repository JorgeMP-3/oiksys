import { existsSync } from "node:fs";
import { ejemploCompleto } from "./ejemplo-completo.mjs";

// ejemplo/ is a tool as a person would keep it, with its oiksys/ folder. A kit on its own does not have it.
if (existsSync(new URL("../../ejemplo/", import.meta.url))) ejemploCompleto("ejemplo", new URL("../../ejemplo/", import.meta.url), { preparado: true });
