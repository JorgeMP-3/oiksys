import { existsSync } from "node:fs";
import { fullCheck } from "./full-check.mjs";

// example/ is a tool as a person would keep it, with its oiksys/ folder. A kit on its own does not have it.
if (existsSync(new URL("../../example/", import.meta.url))) fullCheck("example", new URL("../../example/", import.meta.url), { prepared: true });
