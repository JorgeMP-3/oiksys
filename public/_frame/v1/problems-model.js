// OikSys frame v1 · the problems people tell (docs/contracts/oiksys-problems-v1.md), without the DOM: the limits, what may
// be sent, and what is said of the browser. The page and whoever answers it check the same with this file
// (tests/problems-model.test.mjs).

export const SCHEMA = "oiksys-problems.v1", API = "/api/problems/v1", KINDS = ["problem", "tool"];
export const LIMITS = {
  title: 200, text: 5000, page: 60, device: 120, body: 1_500_000, // characters, and the bytes of a request
  picture: { width: 4096, height: 4096, dots: 2_560_000, bytes: 1_000_000 },
  hourly: 20, list: 50, home: 100, pictureDays: 90,
};
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** One line, without the spaces around it. */
export const oneLine = (value) => String(value ?? "").replace(/\s+/gu, " ").trim();
/** What a person writes in a box: its own lines, the same on every system, and nothing around. */
export const written = (value) => String(value ?? "").replace(/\r\n?/g, "\n").trim();
const CONTROL = /[\p{Cc}\p{Cs}]/u, CONTROL_BUT_LINES = /[^\P{Cc}\n\t]|\p{Cs}/u;
export const titleProblem = (title) => (!title ? "missing" : title.length > LIMITS.title || CONTROL.test(title) ? "invalid" : null);
export const textProblem = (text) => (text.length > LIMITS.text || CONTROL_BUT_LINES.test(text) ? "invalid" : null);

// The browser says it is many things at once: the first of these that it names is the one it is.
const BROWSERS = [["Edge", /Edg(?:e|A|iOS)?\/(\d+)/], ["Samsung Internet", /SamsungBrowser\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+)[\d.]* .*Safari/]];
const SYSTEMS = [["iPhone", /iPhone/], ["iPad", /iPad/], ["Android", /Android/], ["Windows", /Windows/], ["ChromeOS", /CrOS/], ["Mac", /Macintosh/], ["Linux", /Linux/]];
/**
 * With what somebody opens OikSys, as it is read by a person: «Safari 26 en iPhone, 390 × 844». An iPad says it is a Mac: its screen
 * is touched. The whole name the browser gives of itself is never sent.
 * @param {{ agent: string, touch?: number, width: number, height: number, installed?: boolean }} o
 * @param {{ in: (browser: string, system: string) => string, installed: string, unknown: string }} say
 */
export function deviceOf({ agent, touch = 0, width, height, installed = false }, say) {
  const found = BROWSERS.map(([name, own]) => [name, own.exec(agent)?.[1]]).find(([, version]) => version), on = SYSTEMS.find(([, own]) => own.test(agent))?.[0];
  const system = on === "Mac" && touch > 1 ? "iPad" : on, browser = found ? found.join(" ") : installed ? "" : say.unknown;
  return [browser && system ? say.in(browser, system) : browser || system || say.unknown, `${width} × ${height}`, installed ? say.installed : ""].filter(Boolean).join(", ").slice(0, LIMITS.device);
}

/** The ones of a page after those that were there, each one once: between two pages one may have moved. */
export const joined = (items, more) => [...items, ...more.filter((item) => !items.some((one) => one.id === item.id))];
/** The address of one of them, for whoever has to open it. */
export const placeOfProblem = (page, id) => `${page}?ver=problemas&abrir=${encodeURIComponent(id)}`;

/** The list, in the order it is read: what is new for this person, what waits for them, and the rest. */
export const GROUPS = ["answered", "asks", "open", "solved"];
export const placeIn = (item, me) => (item.unread ? "answered" : item.state === "solved" ? "solved" : item.waits_for === "admin" && item.author.id !== me ? "asks" : "open");
