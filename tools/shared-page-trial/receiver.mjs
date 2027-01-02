// Treat every byte coming back from the interpreter as untrusted. Build the
// complete tree first, with fixed components and freshly constructed props.
// Never turn guest data into HTML, a stylesheet, a URL or an event handler.
import { createElement as element } from "react";
import { Action, Big, Choice, Fit, Group, Groups, Page, Row, Rows, Sheets } from "../../deploy/rebuild/draft/page.tsx";
import { classes } from "./classes.mjs";
import { words } from "./es.mjs";

function check(valid) {
  if (!valid) throw Error("Unsupported view");
}
function scalar(value) {
  check(typeof value === "string" || Number.isFinite(value));
  return value;
}
function flag(value) {
  check(value === undefined || typeof value === "boolean");
  return value;
}
function button(id, send) {
  check(Number.isSafeInteger(id) && id >= 0);
  return () => send({ id });
}
function style(value) {
  if (value === undefined) return;
  check(typeof value === "string" && value.split(/\s+/).every(token => classes.has(token)));
  return value;
}

export function receive(text, send, print) {
  check(typeof text === "string" && text.length <= 512000);
  const tree = JSON.parse(text);
  check(tree?.part === "Page");
  let left = 6000;
  function read(node, depth = 0, key = 0) {
    check(depth < 40 && --left >= 0);
    if (node == null || typeof node === "boolean") return node;
    if (typeof node !== "object") return scalar(node);
    const child = (value, index) => read(value, depth + 1, index);
    if (Array.isArray(node)) return node.map(child);
    const { part, props: p } = node;
    check(Object.keys(node).length === 2 && p && typeof p === "object" && !Array.isArray(p));
    const only = (...keys) => check(Object.keys(p).every(k => k === "children" || keys.includes(k)));
    const children = child(p.children);
    switch (part) {
      case "Page":
        only("title", "figure", "say", "actions");
        return element(Page, { key, title: scalar(p.title), figure: p.figure == null ? p.figure : scalar(p.figure),
          say: child(p.say), actions: child(p.actions) }, children);
      case "Row":
        only("done", "note", "onClick");
        return element(Row, { key, done: flag(p.done), note: child(p.note),
          onClick: p.onClick === undefined ? undefined : button(p.onClick, send) }, children);
      case "Group":
        only("title", "note");
        return element(Group, { key, title: scalar(p.title), note: child(p.note) }, children);
      case "Rows": case "Groups": case "Big":
        only();
        return element({ Rows, Groups, Big }[part], { key }, children);
      case "Fit": case "div": case "span": case "h1":
        only("className");
        return element(part === "Fit" ? Fit : part, { key, className: style(p.className) }, children);
      case "Action": {
        only("primary", "disabled", "onClick", "print");
        const paper = flag(p.print);
        check(!paper || p.onClick === undefined);
        return element(Action, { key, primary: flag(p.primary), disabled: flag(p.disabled),
          onClick: paper ? print : button(p.onClick, send) }, paper ? words.print : children);
      }
      case "Choice": {
        only("label", "value", "options", "onChange");
        const id = p.onChange;
        check(Number.isSafeInteger(id) && id >= 0 && Array.isArray(p.options) && p.options.length <= 40);
        const options = p.options.map(pair => {
          check(Array.isArray(pair) && pair.length === 2);
          return pair.map(scalar);
        });
        return element(Choice, { key, label: scalar(p.label), value: scalar(p.value), options,
          onChange: value => send({ id, value }) });
      }
      case "Sheets":
        only("head", "lines", "cols", "rows");
        check(Array.isArray(children) && children.length <= 1000);
        for (const n of [p.cols, p.rows]) check(n === undefined || Number.isInteger(n) && n > 0 && n <= 50);
        return element(Sheets, { key, items: children, rows: p.rows, cols: p.cols, lines: flag(p.lines),
          head: child(p.head), children: item => item });
      default:
        throw Error("Unsupported element");
    }
  }
  return read(tree);
}
