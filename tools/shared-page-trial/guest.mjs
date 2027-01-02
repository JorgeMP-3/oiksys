// Bundled with App for QuickJS. This whole file is UNTRUSTED, including its
// serialization and callback ids. No callbacks or host handles enter this VM.
import { words } from "./es.mjs";

const { clients, order } = JSON.parse(globalThis.input);
export function useCapability(name) {
  return name === "bff.my-clients" ? { status: "ready", data: { clients } } : { status: "error" };
}

// Only the hook pattern in the sample: a fixed sequence of states per opening.
const states = [];
let cursor = 0, events = [];
export function useState(initial) {
  const index = cursor++;
  if (index === states.length) states.push(typeof initial === "function" ? initial() : initial);
  return [states[index], change => {
    states[index] = typeof change === "function" ? change(states[index]) : change;
  }];
}

// Only the client list and the two Spanish date formats used by this sample.
const rank = new Map(order.map((name, i) => [name, i]));
String.prototype.localeCompare = function (other, locale) {
  if (locale !== "es" || !rank.has(String(this)) || !rank.has(other)) throw Error("Unsupported collation");
  return rank.get(String(this)) - rank.get(other);
};
Date.prototype.toLocaleDateString = function (locale, options) {
  if (locale !== "es-ES" || options.day !== "numeric" || !["short", "long"].includes(options.month))
    throw Error("Unsupported date format");
  const month = words.months[this.getMonth()];
  return words.day(this.getDate(), options.month === "short" ? month.slice(0, 3) : month);
};

export const Page = "Page", Action = "Action", Choice = "Choice", Fit = "Fit", Big = "Big",
  Row = "Row", Rows = "Rows", Group = "Group", Groups = "Groups", Sheets = "Sheets", Fragment = "Fragment";

export function jsx(part, props) {
  if (typeof part === "function") return part(props);
  if (part === Fragment) return props.children;
  if (part === Sheets) {
    props.children = props.items.map(props.children);
    delete props.items;
  }
  for (const event of ["onChange", "onClick"]) {
    if (typeof props[event] === "function") props[event] = events.push(props[event]) - 1;
  }
  return { part, props };
}
export { jsx as jsxs };

export function start(app) {
  globalThis.draw = () => {
    const event = JSON.parse(globalThis.input);
    if (event) events[event.id](event.value);
    cursor = 0;
    events = [];
    return JSON.stringify(app());
  };
}
