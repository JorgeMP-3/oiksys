// A person can change only their own photo (oiksys.photos.v1). Only the pixels inside the square leave the browser.
import { html, nothing } from "./lib/lit-html.js";
import { ask, askEnd, button, problemLine } from "./work-controls.js";
import { read, send } from "./work-frame.js";
import { initialsOf } from "./faces.js";
import { PHOTO } from "./client-card-model.js";
import T from "./es-profile-photo.js";

const MINE = "/api/bff/v1/my-photo";
function show(person, photo) {
  person.photo = photo;
  for (const face of document.querySelectorAll(".ok-who .ok-avatar, .ok-agent-menu .ok-topbar-face")) {
    face.replaceChildren(photo ? Object.assign(new Image(), { ...photo, alt: "" }) : initialsOf(person.name));
  }
}

/** Check for a newer photo before replacing one. On a lost response, reconcile without repeating the write. */
export async function savePhoto(person, before, png) {
  const current = await read(MINE);
  if (current.photo?.src !== before) { show(person, current.photo); return T.moved; }
  const answer = await send(MINE, png ? { png } : undefined, png ? "PUT" : "DELETE").catch(() => null);
  const known = answer?.status === 200 && answer.body?.schema_version === "oiksys.photos.v1";
  const { photo } = known ? answer.body : await read(MINE);
  show(person, photo);
  return known ? null : T.failed;
}

/** The caller redraws the page when its photo changes. The crop can also be adjusted with the keyboard. */
export function choosePhoto({ person, saved }) {
  const canvas = Object.assign(document.createElement("canvas"), { width: PHOTO.width, height: PHOTO.height });
  canvas.setAttribute("aria-label", T.crop);
  const where = { x: 50, y: 50, zoom: 100 }, before = person.photo?.src;
  let picture, busy = false, problem, run = 0;
  function paint() {
    const { width, height } = picture, side = Math.min(width, height) * 100 / where.zoom, pen = canvas.getContext("2d");
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, (width - side) * where.x / 100, (height - side) * where.y / 100, side, side, 0, 0, canvas.width, canvas.height);
  }
  async function pick(event) {
    const file = event.target.files[0], now = ++run;
    if (!file) return;
    picture?.close();
    picture = problem = null;
    box.draw();
    try {
      const next = await createImageBitmap(file);
      if (run !== now || !box.open()) return next.close();
      picture = next;
      Object.assign(where, { x: 50, y: 50, zoom: 100 });
      paint();
    } catch { problem = T.bad; }
    box.draw();
  }
  const slide = key => html`<label><span>${T[key]}</span><input type="range" min=${key === "zoom" ? 100 : 0} max=${key === "zoom" ? 400 : 100} .value=${String(where[key])}
    ?disabled=${busy} @input=${event => { where[key] = event.target.valueAsNumber; paint(); }}></label>`;
  async function save() {
    if (busy || !picture) return;
    busy = true;
    box.draw();
    problem = await savePhoto(person, before, canvas.toDataURL("image/png").split(",")[1]).catch(() => T.failed);
    busy = false;
    saved(person.photo);
    if (!problem) box.close();
    else if (box.open()) box.draw();
  }
  const box = ask({ title: person.photo ? T.change : T.add, closed: () => picture?.close(), body: close => html`
    <div class="ok-fill"><label><span>${T.file}</span><input type="file" accept="image/*" ?disabled=${busy} @change=${pick}></label>
      ${picture ? html`${canvas}${["zoom", "x", "y"].map(slide)}` : nothing}
      ${problem ? problemLine(problem) : nothing}
      ${askEnd(close, button({ label: busy ? T.saving : T.save, variant: "primary", disabled: !picture || busy || problem === T.moved, click: save }))}</div>` });
}
