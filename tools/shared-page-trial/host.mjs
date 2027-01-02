import { show, snapshot } from "./mount.mjs";
import { receive } from "./receiver.mjs";
import { words } from "./es.mjs";

const worker = new Worker("/worker.js");
let timer;
function stop() {
  clearTimeout(timer);
  worker.terminate();
  show(words.failed);
  document.getElementById("root").dataset.stopped = "yes";
}
function send(data) {
  if (timer) return;
  timer = setTimeout(stop, 2500);
  worker.postMessage(data);
}
function print(event) {
  if (event.isTrusted && navigator.userActivation.isActive) window.print();
}
worker.onerror = stop;
worker.onmessage = ({ data }) => {
  clearTimeout(timer);
  timer = undefined;
  if (typeof data !== "string") return stop();
  let tree;
  try { tree = receive(data, send, print); }
  catch {
    document.getElementById("root").dataset.rejected = "yes";
    return stop();
  }
  show(tree);
};
window.addEventListener("pagehide", () => {
  worker.terminate();
  clearTimeout(timer);
  show(null);
}, { once: true });
send(snapshot);
