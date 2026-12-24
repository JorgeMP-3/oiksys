// The tokens a page gets: the product's tokens.css and, after it, the theme of the example installation, as the
// build writes them (src/build.mjs).
import { readFile } from "node:fs/promises";
import { installationFile } from "../src/installation.mjs";

export const productTokens = await readFile(new URL("../public/_frame/v1/tokens.css", import.meta.url), "utf8");
export const servedTokens = `${productTokens}\n${await readFile(installationFile("theme.css"), "utf8")}`;
