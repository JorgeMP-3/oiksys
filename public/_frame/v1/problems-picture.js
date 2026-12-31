// OikSys frame v1 · the picture that goes with a problem, drawn again here as a PNG before it is sent. So a photograph leaves
// its place and its date behind, it does not matter what kind of file it was, and what the person sees is what is sent. The
// server does not trust it and draws its own (docs/contracts/oiksys-problems-v1.md).
import { LIMITS } from "./problems-model.js";

const { width: WIDE, height: TALL, dots: DOTS, bytes: BYTES } = LIMITS.picture, SMALLEST = 200, FILE = 60_000_000, failed = (kind) => Object.assign(new Error(kind), { kind });
// How many tones of each colour are left. What has to be read in it are its letters, and they are lost with the size long before than with the
// colours. Without this, the photograph of a screen ended at 675 dots across.
const ALL = 256, FEW = [ALL, 16, 8], FEWEST = FEW.slice(-1);
function withTones(paper, { width, height }, tones) {
  const drawn = paper.getImageData(0, 0, width, height), { data } = drawn, near = Uint8Array.from({ length: 256 }, (_, tone) => Math.round(Math.round(tone / 255 * (tones - 1)) * 255 / (tones - 1)));
  for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] = near[data[i]];
  paper.putImageData(drawn, 0, 0);
}
// As data: what the portal serves admits no other address of a picture that is not its own (`img-src 'self' data:`, src/serve.mjs).
const asData = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(failed("type")); reader.readAsDataURL(file); });

/** @returns {Promise<{ png: string, src: string, width: number, height: number }>}  rejects with `kind`: "type", it cannot be opened; "heavy" */
export async function readPicture(file) {
  if (file.size > FILE) throw failed("heavy");
  const picture = new Image();
  picture.src = await asData(file);
  try { await picture.decode(); } catch { throw failed("type"); }
  const wide = picture.naturalWidth || 1000, tall = picture.naturalHeight || 1000, canvas = document.createElement("canvas"), paper = canvas.getContext("2d", { willReadFrequently: true });
  const most = Math.min(1, WIDE / wide, TALL / tall, Math.sqrt(DOTS / (wide * tall)));
  for (let fit = most; Math.max(wide, tall) * fit >= SMALLEST || fit === 1; fit *= 0.8) for (const tones of fit === most ? FEW : FEWEST) {
    Object.assign(canvas, { width: Math.max(1, Math.floor(wide * fit)), height: Math.max(1, Math.floor(tall * fit)) });
    paper.imageSmoothingQuality = "high";
    paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
    if (tones < ALL) withTones(paper, canvas, tones);
    const src = canvas.toDataURL("image/png"), png = src.slice(src.indexOf(",") + 1);
    // A browser that cannot draw something so large gives an empty one.
    if (!src.includes("image/png") || png.length < 40) throw failed("type");
    if (png.length * 0.75 <= BYTES) return { png, src, width: canvas.width, height: canvas.height };
  }
  throw failed("heavy");
}
