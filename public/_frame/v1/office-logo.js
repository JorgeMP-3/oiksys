// OikSys frame v1 · the logo that a client is drawn with. «La oficina» is the company itself, so it has the one of the company, which every page
// says where it is (src/render-layout.mjs). Whoever gave it one of its own in its card sees that one.
import { isCompany } from "./known-topics.js";

/** @param {{ name?: string, logo?: { src: string, width?: number, height?: number, on?: string } | null }} client */
export function logoOf({ name, logo }) {
  const { companyLogo: src, companyLogoOn: on } = document.body.dataset;
  return logo ?? (src && isCompany(name) ? { src, width: 84, height: 84, on } : null);
}
