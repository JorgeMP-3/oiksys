// OikSys frame v1 · what a company can make its own, and what is right: its name, its word for a client, its colour, its
// logo, the names and menus of its roles and the applications it has on. The page and the server check the same with this
// file. No DOM and no requests (tests/company-model.test.mjs).

/** What the menu shows on each device: the first ones on the phone's bar, some more on the computer, the rest in «Todo». */
export const IN_TABS = 4, IN_MENU = 6;
export const NAME_MAX = 60, ROLE_MAX = 40, WORD_MAX = 40;

// ── The names ──
const NAME = new RegExp(`^[\\p{L}\\p{N}][^\\p{C}<>{}"\`\\\\]{0,${NAME_MAX - 1}}$`, "u");
/** What a person writes, with single spaces and none around. */
export const tidy = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();
export const nameProblem = (name, max = NAME_MAX) => (!name ? "missing" : [...name].length > max ? "long" : NAME.test(name) ? null : "invalid");

// ── The word ──
const WORD = /^\p{Ll}+(?:[ -]\p{Ll}+)*$/u;
export const wordProblem = (word) => (!word ? "missing" : word.length <= WORD_MAX && WORD.test(word) ? null : "invalid");
/** The plural a Spanish speaker would write. It is only the first proposal: the person can correct it. */
function many(word) {
  if (/[aeiouáéó]$/u.test(word)) return word + "s";
  if (/[íú]$/u.test(word)) return word + "es";
  if (/z$/u.test(word)) return word.slice(0, -1) + "ces";
  const last = /^(.*)([áéíóú])([ns])$/u.exec(word);
  if (last) return last[1] + "aeiou"["áéíóú".indexOf(last[2])] + last[3] + "es";
  const early = /^(.*)([aeiou])([^aeiouáéíóú]+)en$/u.exec(word);
  if (early && !/[áéíóú]/u.test(word)) return early[1] + "áéíóú"["aeiou".indexOf(early[2])] + early[3] + "enes";
  if (/[sx]$/u.test(word) && /[aeiou].*[aeiou]/u.test(word)) return word;
  return word + "es";
}
const FEMININE = new Set(["orden", "nave", "clase", "calle", "imagen", "red", "serie", "sede", "ley", "res", "flor", "piel", "llave", "madre"]);
const MASCULINE = new Set(["día", "mapa", "problema", "tema", "programa", "sistema", "plan", "camión", "avión", "césped"]);
/** What is asked of a company, from what it writes first: how it is said of several, and whether it is «la» or «el». */
export function nounOf(singular) {
  const [head, ...rest] = singular.split(/(?= de )/u), words = head.split(" "), first = words[0] ?? "";
  const gender = MASCULINE.has(first) ? "m" : FEMININE.has(first) || /(?:a|[cs]ión|[dt]ad|tud|umbre)$/u.test(first) ? "f" : "m";
  return { singular, plural: words.map((word) => (word ? many(word) : word)).join(" ") + rest.join(""), gender };
}
export const nounProblem = (noun) => (noun == null ? null : wordProblem(noun.singular) ?? wordProblem(noun.plural) ?? (["m", "f"].includes(noun.gender) ? null : "invalid"));

// ── The colour ──
const HEX = /^#[0-9a-f]{6}$/;
const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const linear = (n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4), gamma = (n) => (n <= 0.0031308 ? 12.92 * n : 1.055 * n ** (1 / 2.4) - 0.055);
export const luminance = (hex) => channels(hex).map(linear).reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (light + 0.05) / (dark + 0.05); };
// OKLCH: two colours of the same lightness look equally light, so making one darker does not change which colour it is.
function toLch(hex) {
  const [r, g, b] = channels(hex).map(linear), [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
function toHex(L, C, h) {
  const at = (chroma) => {
    const a = chroma * Math.cos(h), b = chroma * Math.sin(h), [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((n) => n ** 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  };
  // A screen cannot show every colour of this space: it loses strength, never its hue, until it can.
  let chroma = C, rgb = at(chroma);
  while (chroma > 0.002 && rgb.some((n) => n < -0.0005 || n > 1.0005)) rgb = at((chroma *= 0.96));
  return "#" + rgb.map((n) => Math.round(gamma(Math.min(1, Math.max(0, n))) * 255).toString(16).padStart(2, "0")).join("");
}
const mix = (a, b, part) => { const [x, y] = [channels(a), channels(b)]; return "#" + x.map((n, i) => Math.round((n * part + y[i] * (1 - part)) * 255).toString(16).padStart(2, "0")).join(""); };
const READABLE = 4.5, LIGHT = "#f3f4f7", DARK = "#1f2128"; // the hardest ground of each mode with text in this colour (tokens.css)
/** The nearest colour that can be read over `ground`: the same one, darker or lighter only as far as it needs. */
function readable(hex, ground, step) {
  let [L, C, h] = toLch(hex), out = hex;
  while (contrast(out, ground) < READABLE && (step < 0 ? L > 0 : L < 1)) out = toHex((L += step), C, h);
  return out;
}
/** @returns {{ problem: null | "invalid" | "faint", nearest: string | null }} */
export function colourOf(hex) {
  if (!HEX.test(hex ?? "")) return { problem: "invalid", nearest: null };
  return contrast(hex, LIGHT) >= READABLE ? { problem: null, nearest: null } : { problem: "faint", nearest: readable(hex, LIGHT, -0.004) };
}
/** What the colour of a company reaches: the main button, where you are, the links and the focus. Never the mark of OikSys. */
export function coloursOf(hex) {
  const [L, C, h] = toLch(hex), darker = toHex(Math.max(0, L - 0.07), C, h);
  // Lift the company's hue into the light range of the dark palette. Keep muted colours muted.
  // Check the final sRGB values, including the rounding and gamut reduction done by toHex.
  const night = (lightness) => readable(toHex(Math.max(L, lightness), Math.min(C, 0.09), h), DARK, 0.004);
  const bright = night(0.83), soft = mix(bright, "#141519", 0.16);
  return {
    light: { accent: hex, "on-accent": "#ffffff", "accent-soft": mix(hex, "#ffffff", 0.1), marker: mix(hex, "#ffffff", 0.22), "on-accent-soft": darker, action: hex, "on-action": "#ffffff", "action-hover": darker, link: hex, "link-line": mix(hex, "#ffffff", 0.4), focus: hex },
    dark: { accent: bright, "on-accent": "#0b0b0f", "accent-soft": soft, marker: soft, "on-accent-soft": readable(bright, soft, 0.004),
      action: bright, "on-action": "#0b0b0f", "action-hover": night(0.9), link: bright, "link-line": mix(bright, "#141519", 0.5), focus: bright },
  };
}

// ── The logo ──
export const LOGO = { width: 640, height: 320, bytes: 300_000 };
/** A long logo already says the name; one that is not goes beside it, small. */
export const isLong = ({ width, height }) => width / height > 2;

// ── All of it ──
/** What has changed between two companies, as the names of the parts. */
export function changedParts(a, b) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  return ["name", "logo", "colour", "noun"].filter((part) => !same(part === "logo" ? a.logo?.id ?? null : a[part], part === "logo" ? b.logo?.id ?? null : b[part]))
    .concat(Object.keys(a.roles).some((id) => !same(a.roles[id], b.roles[id])) ? ["roles"] : [], same([...a.off].sort(), [...b.off].sort()) ? [] : ["applications"]);
}
/**
 * What this person changed, from `base` to `draft`, put over what the company is `now`. A role that came or went in between
 * is as it is now. `both`: what the two changed, each to something else, as { part, role?, field? }.
 */
export function carryOver(base, draft, now) {
  const both = [], id = (logo) => logo?.id ?? null, value = (one, part) => JSON.stringify(part === "logo" ? id(one) : one);
  const merged = (part, a, mine, theirs, where = {}) => {
    if (value(mine, part) === value(a, part)) return theirs;
    if (value(theirs, part) !== value(a, part) && value(theirs, part) !== value(mine, part)) both.push({ part, ...where });
    return mine;
  };
  const company = { ...now, ...Object.fromEntries(["name", "logo", "colour", "noun"].map((part) => [part, merged(part, base[part], draft[part], now[part])])) };
  company.roles = Object.fromEntries(Object.entries(now.roles).map(([role, theirs]) => {
    const a = base.roles[role], mine = draft.roles[role];
    return [role, a && mine ? { ...theirs, ...Object.fromEntries(["label", "menu"].map((field) => [field, merged("roles", a[field], mine[field], theirs[field], { role, field })])) } : theirs];
  }));
  const put = draft.off.filter((app) => !base.off.includes(app)), taken = base.off.filter((app) => !draft.off.includes(app));
  company.off = [...new Set([...now.off, ...put])].filter((app) => !taken.includes(app));
  return { company, both };
}
/**
 * The first thing that is not right, as { part, problem, role? }, or null. What an installation brought from before
 * these rules, and nobody has touched since it was `saved`, does not stop anybody from changing the rest.
 */
export function problemOf(company, saved = null) {
  const touched = (part) => !saved || JSON.stringify(company[part]) !== JSON.stringify(saved[part]);
  const name = touched("name") && nameProblem(company.name), noun = touched("noun") && nounProblem(company.noun), colour = company.colour != null && touched("colour") && colourOf(company.colour).problem;
  if (name) return { part: "name", problem: name };
  if (colour) return { part: "colour", problem: colour };
  if (noun) return { part: "noun", problem: noun };
  const roles = Object.entries(company.roles).map(([role, { label }]) => ({ role, label, key: label.toLocaleLowerCase("es"), renamed: !saved || saved.roles[role]?.label !== label }));
  for (const [i, { role, label, key, renamed }] of roles.entries()) {
    if (!renamed) continue;
    const problem = nameProblem(label, ROLE_MAX) ?? (roles.some((other, j) => other.key === key && (j < i || (j > i && !other.renamed))) ? "repeated" : null);
    if (problem) return { part: "roles", role, problem };
  }
  return null;
}
