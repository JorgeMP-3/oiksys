import { workDocument } from "./render-layout.mjs";
import W from "../public/_frame/v1/es-webs.js";

export const websPage = (o) => workDocument({ ...o, current: "webs", title: W.title,
  action: { id: "new-web", label: W.new }, script: "/_frame/v1/webs.js", styles: ["/_frame/v1/webs.css"],
  main: '<div class="ok-app-root" data-ok-webs></div>' });
