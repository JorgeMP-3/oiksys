// OikSys frame v1 · the logo a person chooses, drawn again here as a small PNG before it is sent. So it does not matter what
// the file was: an SVG, which can carry scripts, is only ever opened as an image, and a photo leaves its place and its date
// behind. It also says over which ground it can be seen. The server draws it once more (src/company-logo.mjs).
import { LOGO } from "./company-model.js";

const failed = (kind) => Object.assign(new Error(kind), { kind });
const asData = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
function paper(width, height) { const canvas = document.createElement("canvas"); Object.assign(canvas, { width, height }); return canvas.getContext("2d", { willReadFrequently: true }); }

/** The part of the picture that is not its margin: what is transparent, or of the same colour as its corner. */
export function inside({ data, width, height }) {
  const corner = data.slice(0, 4), margin = (at) => data[at + 3] < 12 || (corner[3] > 250 && Math.abs(data[at] - corner[0]) + Math.abs(data[at + 1] - corner[1]) + Math.abs(data[at + 2] - corner[2]) < 18);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (!margin((y * width + x) * 4)) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
const linear = (n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4), contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** Over which ground it is seen, when it has no ground of its own: a white one, the dark one of OikSys, or any. */
export function groundOf({ data }) {
  let visible = 0, clear = 0, onWhite = 0, onDark = 0;
  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] < 128) { clear++; continue; }
    const light = 0.2126 * linear(data[at]) + 0.7152 * linear(data[at + 1]) + 0.0722 * linear(data[at + 2]);
    visible++;
    if (contrast(light, 1) >= 1.6) onWhite++;
    if (contrast(light, 0.007) >= 1.9) onDark++;
  }
  if (clear < (visible + clear) * 0.02 || (onWhite > visible * 0.6 && onDark > visible * 0.6)) return "any";
  return onWhite >= onDark ? "light" : "dark";
}

/** @returns {Promise<{ id: string, png: string, width: number, height: number, on: "any" | "light" | "dark" }>}  rejects with `kind`: "type", "empty" or "heavy" */
export async function readLogo(file) {
  const picture = new Image();
  try { picture.src = await asData(file); await picture.decode(); } catch { throw failed("type"); }
  // A drawing without a size of its own is drawn large: it loses nothing.
  const wide = picture.naturalWidth || 1000, tall = picture.naturalHeight || 500, scale = /svg/.test(file.type) ? 1200 / Math.max(wide, tall) : Math.min(1, 1200 / Math.max(wide, tall));
  const whole = paper(Math.max(1, Math.round(wide * scale)), Math.max(1, Math.round(tall * scale)));
  let part;
  try { whole.drawImage(picture, 0, 0, whole.canvas.width, whole.canvas.height); part = inside(whole.getImageData(0, 0, whole.canvas.width, whole.canvas.height)); } catch { throw failed("type"); }
  if (!part) throw failed("empty");
  for (let fit = Math.min(1, LOGO.width / part.width, LOGO.height / part.height); fit * part.width >= 24; fit *= 0.7) {
    const [width, height] = [part.width, part.height].map((n) => Math.max(1, Math.round(n * fit))), small = paper(width, height);
    small.imageSmoothingQuality = "high";
    small.drawImage(whole.canvas, part.left, part.top, part.width, part.height, 0, 0, width, height);
    const png = small.canvas.toDataURL("image/png").split(",")[1];
    if (png.length * 0.75 < LOGO.bytes) return { id: "new-" + crypto.randomUUID(), png, width, height, on: groundOf(small.getImageData(0, 0, width, height)) };
  }
  throw failed("heavy");
}
