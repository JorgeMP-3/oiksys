// OikSys frame v1 · the picture that goes with a problem, drawn again here as a PNG before it is sent. So a photograph leaves
// its place and its date behind, it does not matter what kind of file it was, and what the person sees is what is sent. The
// server does not trust it and draws its own (docs/contracts/oiksys-problems-v1.md).
import { LIMITS } from "./problems-model.js";

const { width: WIDE, height: TALL, bytes: BYTES } = LIMITS.picture, SMALLEST = 200, FILE = 60_000_000, failed = (kind) => Object.assign(new Error(kind), { kind });
// As data: what the portal serves admits no other address of a picture that is not its own (`img-src 'self' data:`, src/serve.mjs).
const asData = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(failed("type")); reader.readAsDataURL(file); });

/** @returns {Promise<{ png: string, src: string, width: number, height: number }>}  rejects with `kind`: "type", it cannot be opened; "heavy" */
export async function readPicture(file) {
  if (file.size > FILE) throw failed("heavy");
  const picture = new Image();
  picture.src = await asData(file);
  try { await picture.decode(); } catch { throw failed("type"); }
  const wide = picture.naturalWidth || 1000, tall = picture.naturalHeight || 1000, canvas = document.createElement("canvas"), paper = canvas.getContext("2d");
  for (let fit = Math.min(1, WIDE / wide, TALL / tall); Math.max(wide, tall) * fit >= SMALLEST || fit === 1; fit *= 0.75) {
    Object.assign(canvas, { width: Math.max(1, Math.round(wide * fit)), height: Math.max(1, Math.round(tall * fit)) });
    paper.imageSmoothingQuality = "high";
    paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL("image/png"), png = src.slice(src.indexOf(",") + 1);
    // A browser that cannot draw something so large gives an empty one.
    if (!src.includes("image/png") || png.length < 40) throw failed("type");
    if (png.length * 0.75 <= BYTES) return { png, src, width: canvas.width, height: canvas.height };
  }
  throw failed("heavy");
}
