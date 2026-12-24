// One illustration per application (src/art/<id>.mjs) with its animation in public/art/<id>.js and its styles in
// public/art/<id>.css. The common pieces, in elements.mjs and public/art/base.css.
import plane from "./plane.mjs";
import grapheus from "./grapheus.mjs";
import analysis from "./analysis.mjs";
import mcp from "./mcp.mjs";
import correo from "./correo.mjs";
import clickup from "./clickup.mjs";
import vault from "./vault.mjs";
import issues from "./issues.mjs";
import webs from "./webs.mjs";

export const arts = { plane, grapheus, analysis, mcp, correo, clickup, vault, issues, webs };
