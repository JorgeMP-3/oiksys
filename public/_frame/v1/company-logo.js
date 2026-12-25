// OikSys frame v1 · the logo a person chooses, drawn again here as a small PNG before it is sent. So it does not matter what
// the file was: an SVG, which can carry scripts, is only ever opened as an image, and a photo leaves its place and its date
// behind. It also says over which ground it can be seen, and its main colours.
import { contrast, LOGO } from "./company-model.js";

const failed = (kind) => Object.assign(new Error(kind), { kind });
const asData = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
const hex = (r, g, b) => "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
function paper(width, height) { const canvas = document.createElement("canvas"); Object.assign(canvas, { width, height }); return canvas.getContext("2d", { willReadFrequently: true }); }

/** The part of the picture that is not its margin: what is transparent, or of the same colour as its corner. */
function inside({ data, width, height }) {
  const corner = data.slice(0, 4), margin = (at) => data[at + 3] < 12 || (corner[3] > 250 && Math.abs(data[at] - corner[0]) + Math.abs(data[at + 1] - corner[1]) + Math.abs(data[at + 2] - corner[2]) < 18);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (!margin((y * width + x) * 4)) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}
/** Over which ground it is seen, when it has no ground of its own, and the strong colours it has most of. */
function look({ data }) {
  const seen = new Map();
  let visible = 0, clear = 0, onWhite = 0, onBlack = 0;
  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] < 128) { clear++; continue; }
    visible++;
    const key = hex(...[0, 1, 2].map((i) => Math.min(255, Math.round(data[at + i] / 24) * 24)));
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const [colour, n] of seen) { if (contrast(colour, "#ffffff") >= 1.6) onWhite += n; if (contrast(colour, "#141519") >= 1.9) onBlack += n; }
  const strong = [...seen].filter(([colour, n]) => { const parts = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)); return n > visible * 0.02 && Math.max(...parts) - Math.min(...parts) > 48; }).sort((a, b) => b[1] - a[1]);
  const colours = [], away = (a, b) => [1, 3, 5].reduce((sum, i) => sum + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0) > 96;
  for (const [colour] of strong) if (colours.length < 3 && colours.every((other) => away(other, colour))) colours.push(colour);
  const own = clear < (visible + clear) * 0.02; // it brings its own ground
  return { on: own || (onWhite > visible * 0.6 && onBlack > visible * 0.6) ? "any" : onWhite >= onBlack ? "light" : "dark", colours };
}

/** @returns {Promise<{ id: string, png: string, src: string, width: number, height: number, on: "any" | "light" | "dark", colours: string[] }>}  rejects with `kind`: "type", "empty" or "heavy" */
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
    const src = small.canvas.toDataURL("image/png"), png = src.slice(src.indexOf(",") + 1);
    if (png.length * 0.75 < LOGO.bytes) return { id: `new-${Date.now()}`, png, src, width, height, ...look(small.getImageData(0, 0, width, height)) };
  }
  throw failed("heavy");
}
