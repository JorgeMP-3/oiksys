// The page of Peticiones: joins what has been read (store.js) with what is drawn (view.js) and with the frame of the portal.
import { band, returned, startFrame } from "./frame.js";
import { again, current, draw, go, hrefOf, state, watch } from "./store.js";
import { groups } from "./model.js";
import { mountPage } from "./view.js";
import T from "./texts.js";

const view = mountPage(document.querySelector("[data-rq]"));
const top = band({ onAction: () => go({ view: state.place.view, form: "1" }), onView: (id) => go({ view: id }), onBack: () => go({ view: state.place.view }) });
watch(() => {
  const { place, kind, board } = state, ready = kind === "ready", [mine, changed] = ready ? groups(board) : [];
  top.view(place.view, { open: ready ? mine.rows.length + changed.rows.length : null });
  top.offer(ready && board.grants.ask.length > 0);
  top.open(Boolean(ready && (place.open || place.form)));
  document.title = (current()?.subject ? current().subject + " · " : "") + T.title + " · OikSys";
  view.draw();
});
startFrame({ own: () => (state.board?.items ?? []).map((row) => ({ title: row.subject, url: hrefOf({ view: "open", open: row.id }), context: T.title })) });
returned(again);
draw();
again();
