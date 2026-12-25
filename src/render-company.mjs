// «Tu empresa»: what a company makes its own without programming. The page is drawn by public/_frame/v1/company-view.js.
import T from "../public/_frame/v1/es-company.js";
import PAGES from "../public/_frame/v1/pages.js";
import { workDocument } from "./render-layout.mjs";

export const companyPage = (o) => workDocument({ ...o, current: "company", title: T.title, script: "/_frame/v1/company.js", styles: ["/_frame/v1/company.css"],
  views: Object.entries(T.views).map(([id, label], i) => ({ id, label, href: i ? `${PAGES.company}?ver=${id}` : PAGES.company })), action: { id: "save-company", label: T.save, icon: "check" }, main: `<div class="ok-app-root" data-ok-company></div>` });
