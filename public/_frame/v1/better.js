// The proposals of the sample «antes y después» (deploy/better) that are on for whoever looks: the door of the sample
// writes their names in <html data-ok-better>, and without it none is on. When one goes in, its question goes from here
// and from better.css, and what it did stays.
const on = new Set((globalThis.document?.documentElement.dataset.okBetter ?? "").split(" ").filter(Boolean));
/** @param {"rows" | "client" | "pieces" | "write" | "find" | "menu" | "plan" | "beside" | "people" | "turned" | "kept" | "figures" | "who" | "said" | "where"} id */
export const better = (id) => on.has(id);
