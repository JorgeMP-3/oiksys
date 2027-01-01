// OikSys frame v1 · what is written of a client in its card, and what is right: its line, its colour and who to talk to there. The page
// and the server check the same with this file. No DOM and no requests (docs/contracts/oiksys-client-card-v1.md).

export const MOST = { line: 100, name: 80, role: 80, phone: 40, email: 254 };
/** What the server takes of a photo: a PNG that the browser has drawn again. The one of a logo is `LOGO` (company-model.js). */
export const PHOTO = { width: 256, height: 256, bytes: 300_000 };

// It ends in a `tel:`, so it is what a telephone dials, written with the spaces and signs that people use.
export const goodPhone = (text) => text.length <= MOST.phone && /^\+?[0-9 ()./-]+$/.test(text) && /^[0-9]{3,20}$/.test(text.replace(/[^0-9]/g, ""));
// It ends in a `mailto:`, where «?», «&» and «%» would add a subject or somebody else in copy.
export const goodEmail = (text) => text.length <= MOST.email && /^[A-Za-z0-9.!#$'*+/=^_`{|}~-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(text);

export const digitsOf = text => text.replace(/[^0-9]/g, '').replace(/^00(?=[1-9])/, '');
/** The digits of what is written only with digits and the signs of a telephone, or null. All together: `600 000 000` is one number, not three. */
export const numberIn = query => /^[\d\s+().\/\p{Pd}\p{Cf}]+$/u.test(query) && digitsOf(query).length > 1 ? digitsOf(query) : null;
/** The same telephone, or a part of it, with the prefix of the country (three digits at most) in one of the two, in both or in none. */
export const sameNumber = (asked, kept) => kept.includes(asked) || (kept.length > 6 && asked.length - kept.length <= 3 && asked.endsWith(kept));

const linear = (n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
const parts = (colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
const light = (rgb) => { const [r, g, b] = rgb.map((n) => linear(n / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const written = (rgb) => "#" + rgb.map((n) => n.toString(16).padStart(2, "0")).join("");
/** How well one colour is read over another, from 1 to 21. A text needs 4.5. */
export function contrast(a, b) { const [low, high] = [light(parts(a)), light(parts(b))].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); }

/** The grounds of the portal where a colour is hardest to read: the darkest of the light ones and the lightest of the dark ones. */
export const GROUNDS = { light: "#eceef2", dark: "#20312e" };
const READ = 4.5;
/** The same colour, moved towards `end` only as much as it needs to be read over `ground`. */
function readable(colour, ground, end) {
  const from = parts(colour);
  for (let step = 0; step <= 50; step++) {
    const moved = written(from.map((n) => Math.round(n + (end - n) * step / 50)));
    if (contrast(moved, ground) >= READ) return moved;
  }
  return end ? "#ffffff" : "#000000";
}
/** `#rrggbb` in small letters, or null when it is anything else. */
export const colourOf = (text) => (typeof text === "string" && /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : null);
/**
 * The colour of a client with the ones that make it readable, so that nobody works it out twice: `ink`, what is written over it; `on_light`
 * and `on_dark`, itself as a text or a line over the grounds of the portal.
 */
export const colours = (value) => ({ value, ink: contrast(value, "#ffffff") >= READ ? "#ffffff" : "#000000",
  on_light: readable(value, GROUNDS.light, 0), on_dark: readable(value, GROUNDS.dark, 255) });
