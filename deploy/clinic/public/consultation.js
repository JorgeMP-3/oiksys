import { band, startFrame } from "/_frame/v1/work-frame.js";

startFrame();
band().view(new URLSearchParams(location.search).get("vista") === "semana" ? "week" : "day");
document.querySelector(".visit[aria-current]")?.scrollIntoView({ block: "nearest" });
