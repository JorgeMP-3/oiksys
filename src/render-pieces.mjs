// Piezas (/next/estudio/): the document of the page, in the frame the server writes. pieces.js gives it life.
import P from "../public/_frame/v1/es-pieces.js";
import { workDocument } from "./render-layout.mjs";

export const piecesPage = (o) => workDocument({ ...o, current: "studio", title: P.title, script: "/_frame/v1/pieces.js", styles: ["/_frame/v1/pieces.css"],
  views: [{ id: "flow", label: P.views.flow, href: "?" }, { id: "team", label: P.views.team, href: "?vista=equipo" }], action: { id: "approve", label: P.many, icon: "check" }, main: `<div class="ok-app-root" data-ok-pieces></div>` });
