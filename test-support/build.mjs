import { build as buildPortal } from "../src/build.mjs";
export const pluginsFixture = new URL("./plugins-fixture.json", import.meta.url);
export const build = (directory, options = {}) => buildPortal(directory, { pluginsFile: pluginsFixture, ...options });
