// Resultados, as the build writes it: the frame, the periods in the band of the views and the place of the page
// (public/_frame/v1/results.js). None of them is marked as the open one: that depends on the address and the person.
import R from "../public/_frame/v1/es-results.js";
import { PERIODS } from "../public/_frame/v1/results-facts.js";
import { workDocument } from "./render-layout.mjs";

export const resultsPage = (o) => workDocument({ ...o, current: "results", title: R.title, script: "/_frame/v1/results.js", styles: ["/_frame/v1/results.css"],
  views: [...PERIODS, "other"].map((id) => ({ id, label: R.periods[id], href: `?periodo=${id}` })), main: `<div class="ok-app-root" data-ok-results></div>` })
  .replace(/(data-ok-view="[^"]*") aria-current="true"/, "$1");
