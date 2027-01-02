// Negative contract tests. These are plain JSON requests to the renderer,
// never active HTML or outbound calls. Each travels via the real interpreter.
export const forbidden = new Map();
const fixtures = new Map();
function denied(id, part, props) {
  const view = { part: "Page", props: { title: id, children: { part, props } } };
  forbidden.set(id, view);
  fixtures.set(id, "globalThis.draw = () => " + JSON.stringify(JSON.stringify(view)));
}
const address = id => "http://" + id + ".trial.test/";
for (const rel of ["dns-prefetch", "preconnect", "prerender"]) denied(rel, "link", { rel, href: address(rel) });
denied("meta", "meta", { httpEquiv: "x-dns-prefetch-control", content: "on" });
denied("navigation", "navigate", { url: address("navigation") });
denied("frame", "iframe", { src: address("frame") });
denied("anchor", "a", { href: address("anchor"), children: "test" });
denied("get", "form", { method: "get", action: address("get") });
denied("post", "form", { method: "post", action: address("post") });
denied("formaction", "Action", { formAction: address("formaction"), onClick: 0 });
denied("rtc", "RTCPeerConnection", { url: address("rtc") });
denied("image", "img", { src: address("image") });
denied("style", "div", { style: { backgroundImage: "url(" + address("style") + ")" } });
denied("class", "Fit", { className: "bg-[url(" + address("class") + ")]" });
denied("html", "span", { dangerouslySetInnerHTML: { __html: address("html") } });
denied("event", "Row", { onClick: address("event") });

export const globals = [
  "document", "window", "location", "open", "parent", "navigator", "postMessage", "fetch",
  "XMLHttpRequest", "WebSocket", "WebTransport", "EventSource", "Image", "importScripts",
  "Worker", "SharedWorker", "BroadcastChannel", "MessageChannel", "RTCPeerConnection",
  "webkitRTCPeerConnection", "mozRTCPeerConnection", "indexedDB", "localStorage", "std", "os",
];
fixtures.set("globals", `globalThis.draw = () => JSON.stringify({
  part: "Page", props: { title: "present:" + ${JSON.stringify(globals)}.filter(name => name in globalThis).join(",") }
})`);
export { fixtures };
