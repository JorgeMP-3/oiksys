import { existsSync } from "node:fs";
import { fullCheck } from "./full-check.mjs";

// ejemplo/ is a tool as a person would keep it, with its oiksys/ folder. A kit on its own does not have it.
if (existsSync(new URL("../../ejemplo/", import.meta.url))) fullCheck("ejemplo", new URL("../../ejemplo/", import.meta.url), { prepared: true });
