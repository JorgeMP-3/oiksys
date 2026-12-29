// The picture that somebody chooses, drawn again here before it is sent. So a photograph leaves its place and its date behind,
// it does not matter what kind of file it was, and what the person sees is what is sent. The server does not trust it (jpeg.mjs).
const failed = (kind) => Object.assign(new Error(kind), { kind });
// Within what the server takes (`MOST`, application.mjs). A poster of A3 keeps its small print, and a long one is not made narrow.
const LARGE = { side: 8000, pixels: 6_000_000, bytes: 2_000_000 }, SMALL = { side: 360, pixels: 130_000, bytes: 40_000 }, FILE = 80_000_000;

async function opened(file) {
  const address = URL.createObjectURL(file), picture = new Image();
  try {
    await new Promise((resolve, reject) => { picture.onload = resolve; picture.onerror = () => reject(failed("unreadable")); picture.src = address; });
    // One that is only drawn, without a size of its own, would come out empty.
    if (!picture.naturalWidth || !picture.naturalHeight) throw failed("unreadable");
    await picture.decode().catch(() => { /* a browser that does not do it beforehand does it when it draws */ });
    return { picture, close: () => URL.revokeObjectURL(address) };
  } catch (error) { URL.revokeObjectURL(address); throw error; }
}
async function drawn(picture, most) {
  const { naturalWidth: wide, naturalHeight: tall } = picture, canvas = document.createElement("canvas"), paper = canvas.getContext("2d");
  try {
    for (let fit = Math.min(1, most.side / wide, most.side / tall, Math.sqrt(most.pixels / (wide * tall))); ; fit *= 0.8) {
      Object.assign(canvas, { width: Math.max(1, Math.floor(wide * fit)), height: Math.max(1, Math.floor(tall * fit)) });
      // What was transparent is white, as on paper: a JPEG would make it black.
      paper.fillStyle = "#fff";
      paper.fillRect(0, 0, canvas.width, canvas.height);
      paper.imageSmoothingQuality = "high";
      paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.8, 0.7]) {
        const file = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
        // A browser that cannot draw something so large gives nothing, or gives it as another kind.
        if (file?.type !== "image/jpeg" || !file.size) throw failed("unreadable");
        if (file.size <= most.bytes) return file;
      }
      if (Math.max(canvas.width, canvas.height) < 64) throw failed("heavy");
    }
    // A phone counts what a canvas holds until it is empty.
  } finally { canvas.width = canvas.height = 0; }
}

/** @returns {Promise<{ large: Blob, small: Blob }>}  rejects with `kind`: "unreadable", it cannot be opened here; "heavy" */
export async function readPicture(file) {
  if (file.size > FILE) throw failed("heavy");
  const { picture, close } = await opened(file);
  try { return { large: await drawn(picture, LARGE), small: await drawn(picture, SMALL) }; } finally { close(); }
}
