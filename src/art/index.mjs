// Una ilustración por aplicación (src/art/<id>.mjs) con su animación en public/art/<id>.js y sus
// estilos en public/art/<id>.css. Las piezas comunes, en elements.mjs y public/art/base.css.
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
