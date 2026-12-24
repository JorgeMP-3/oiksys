// OikSys frame v1 · Guías: the shared frame and the filter (page.js), and the player. A video opens large with its
// chapters; nothing is downloaded until the person presses it. Same list as today's page: /guias/videos.json.
import { session } from "./page.js";
import T from "./es.js";
import { el, read } from "./dom.js";

const t = T.guides, player = session && document.querySelector("[data-ok-player]");
if (player) {
  const video = player.querySelector("video"), list = player.querySelector("[data-ok-chapters]"), failed = player.querySelector("[data-ok-player-error]");
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  // A failed read is not remembered: the next press asks again.
  let videos;
  const data = () => (videos ??= read("/guias/videos.json").catch(() => { videos = undefined; return null; }));
  let opener = null;

  async function open(id, at, from) {
    opener = from;
    const all = await data(), v = all?.[id];
    failed.hidden = Boolean(v);
    if (v && video.dataset.id !== id) {
      video.dataset.id = id;
      video.poster = "/" + v.poster;
      video.src = "/" + v.src;
      // Captions burned into the picture are not shown twice.
      video.replaceChildren(el("track", { kind: "captions", srclang: "es", label: t.captions, src: "/" + v.track, default: v.captions_burned !== true }));
      list.replaceChildren(...(v.chapters ?? []).map((c) => el("li", {}, el("button", { type: "button", "data-ok-at": String(c.at) }, el("span", { class: "ok-num", text: clock(c.at) }), c.title))));
    }
    player.querySelector("#ok-player-title").textContent = v?.title ?? "";
    video.hidden = list.hidden = !v;
    if (!player.open) player.showModal();
    if (!v) return;
    // With preload="none" the download starts at play(); the jump to a chapter waits for the metadata.
    if (video.readyState >= 1) video.currentTime = at; else if (at) video.addEventListener("loadedmetadata", () => { video.currentTime = at; }, { once: true });
    video.play().catch(() => {});
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ok-play]");
    if (button) open(button.dataset.okPlay, Number(button.dataset.okAt ?? 0), button);
  });
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ok-at]");
    if (!button) return;
    video.currentTime = Number(button.dataset.okAt);
    video.play().catch(() => {});
  });
  video.addEventListener("timeupdate", () => {
    let current = null;
    for (const button of list.querySelectorAll("[data-ok-at]")) if (Number(button.dataset.okAt) <= video.currentTime) current = button;
    for (const button of list.querySelectorAll("[data-ok-at]")) button.toggleAttribute("aria-current", button === current);
  });
  // Closing by the button, the backdrop or Escape stops the video and returns the focus to what opened it.
  player.addEventListener("click", (event) => { if (event.target === player || event.target.closest("[data-ok-player-close]")) player.close(); });
  player.addEventListener("close", () => { video.pause(); opener?.focus(); });
}
