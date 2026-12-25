// Plan, as the build writes it: the frame, its four views and the place where plan-view.js draws the month.
import T from "../public/_frame/v1/es-plan.js";
import { workDocument } from "./render-layout.mjs";

export const planPage = (o) => workDocument({ ...o, current: "plan", title: T.title, script: "/_frame/v1/plan.js", styles: ["/_frame/v1/plan.css"],
  views: Object.entries(T.views).map(([id, label]) => ({ id, label, href: id === "month" ? "?" : `?vista=${id}` })), main: `<div class="ok-app-root" data-ok-plan></div>` });
