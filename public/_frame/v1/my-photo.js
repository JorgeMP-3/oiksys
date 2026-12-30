// OikSys frame v1 · the photo of whoever is in Mi perfil: it is put, changed and taken away here, and everybody of the team sees it
// beside what they do (docs/contracts/oiksys-photos-v1.md). Without one they are their initials.
//
// The photo is drawn again here before it is sent: a small square, without the place and the date that the file of a phone carries.
import { html, nothing } from "./lib/lit-html.js";
import { photoOf } from "./application-work.js";
import { face, initialsOf } from "./faces.js";
import T from "./es-photo.js";
import W from "./es-work.js";
import { button, problemLine } from "./work-controls.js";

const MINE = "/api/bff/v1/my-photo", SIDE = 256, BYTES = 300_000, LEAST = 96;
const failed = (kind) => Object.assign(new Error(kind), { kind });
const asData = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
/** The part of a photo that is kept: a square, from the middle, and of an upright one, a little above, where the face is. */
export function squareOf(width, height) { const side = Math.min(width, height); return { side, left: Math.round((width - side) / 2), top: Math.round((height - side) * 0.36) }; }

/** @returns {Promise<string>}  the PNG, in base64. It rejects with `kind`: "type" or "heavy" */
export async function readPhoto(file) {
  const picture = new Image();
  try { picture.src = await asData(file); await picture.decode(); } catch { throw failed("type"); }
  const { side, left, top } = squareOf(picture.naturalWidth || SIDE, picture.naturalHeight || SIDE);
  for (let size = Math.min(SIDE, side); size >= LEAST; size = Math.round(size * 0.8)) {
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size }), paper = canvas.getContext("2d");
    paper.imageSmoothingQuality = "high";
    paper.drawImage(picture, left, top, side, side, 0, 0, size, size);
    const png = canvas.toDataURL("image/png").split(",")[1];
    if (png.length * 0.75 < BYTES) return png;
  }
  throw failed(side < LEAST ? "type" : "heavy");
}

/**
 * @param {{ person: { id: string, name: string }, read: (url: string) => Promise<any>, send: (url: string, body: object, method: string) => Promise<{ status: number, body: any }>, tell: () => void, changed?: (photo: object | null) => void, prepare?: (file: File) => Promise<string> }} o
 *   tell: something is to be drawn again. changed: the photo is another one, and the page has it elsewhere
 */
export function createMyPhoto({ person, read, send, tell, changed = () => {}, prepare = readPhoto }) {
  let state = { kind: "loading", photo: null, busy: false, problem: null, did: null }, turn = 0;
  const set = (change) => { state = { ...state, ...change }; tell(); }, own = (body) => photoOf(body?.photo, person.id);
  async function load() {
    const mine = ++turn;
    try { const body = await read(MINE); if (mine === turn) set({ kind: "ready", photo: own(body) }); } catch { if (mine === turn) set({ kind: "down" }); }
  }
  async function write(what, make) {
    if (state.busy) return;
    set({ busy: true, problem: null, did: null });
    let answer;
    try {
      const body = await make();
      answer = await send(MINE, body, what === "put" ? "PUT" : "DELETE");
    } catch (error) { return set({ busy: false, problem: error?.kind ?? "unknown" }); }
    if (!(answer?.status >= 200 && answer.status < 300)) return set({ busy: false, problem: answer?.body?.error?.code === "picture_invalid" ? "type" : "down" });
    turn++;
    const photo = own(answer.body);
    set({ kind: "ready", busy: false, photo, did: what });
    changed(photo);
  }
  return { state: () => state, load, put: (file) => write("put", async () => ({ png: await prepare(file) })), take: () => write("take", async () => ({})) };
}

/** Whoever it is, large, with what can be done with their photo. */
export function photoView({ person, photo }) {
  const chosen = (event) => { const { target } = event, [file] = target.files; target.value = ""; if (file) photo.put(file); };
  return () => {
    const { kind, photo: own, busy, problem, did } = photo.state();
    return html`<section class="ok-me-photo" aria-label=${T.about} aria-busy=${busy ? "true" : nothing}>${face({ ...person, photo: own }, "l")}
      <div><b>${person.name}</b><p class="ok-quiet" role="status">${busy ? T.busy : did ? T.did[did] : kind === "loading" ? "\u00a0" : own ? T.about : T.without}</p>
        ${kind === "down" ? problemLine(T.down, html`<button type="button" @click=${photo.load}>${W.retry}</button>`) : nothing}
        ${problem ? problemLine(T.problems[problem] ?? T.problems.down) : nothing}
        <p class="ok-me-do"><label class="ok-btn ok-file"><input type="file" accept="image/*" class="ok-sr" ?disabled=${busy} @change=${chosen}>${own ? T.another : T.put}</label>${own ? button({ label: T.take, variant: "quiet", disabled: busy, click: photo.take }) : nothing}</p></div></section>`;
  };
}
/** The face of this person in the frame, which the server wrote before. */
export function faceInFrame(person, photo) {
  for (const avatar of document.querySelectorAll(".ok-who .ok-avatar")) avatar.replaceChildren(photo ? Object.assign(document.createElement("img"), { src: photo.src, width: photo.width, height: photo.height, alt: "" }) : initialsOf(person.name));
}
