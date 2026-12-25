// Both written guides describe the entries in the installed menu, including a flat menu.
import T from "../public/_frame/v1/es.js";
import { menuAreas, sectionName, TOP, FOOT } from "../public/_frame/v1/menu-model.js";

const list = names => new Intl.ListFormat("es", { type: "conjunction" }).format(names);

export function guideMenu(matrix) {
  const sections = matrix.sections.filter(s => s.status !== "soon");
  const areas = menuAreas(matrix), groups = areas.map(area => area.label ?? T.frame.groups[area.id]);
  const placed = new Set([...TOP, ...FOOT, ...areas.flatMap(area => area.entries)]);
  const name = s => sectionName(matrix, s);
  const label = Object.fromEntries(sections.map(s => [s.id, name(s)]));
  const top = list([label.home, T.frame.entries.tray, label.plan, T.frame.entries.clients,
    ...sections.filter(s => !placed.has(s.id)).map(name)].filter(Boolean));
  const modules = sections.filter(s => s.status === "module")
    .sort((a, b) => Number(FOOT.includes(a.id)) - Number(FOOT.includes(b.id)) || name(a).localeCompare(name(b), "es"))
    .map(name);
  const phrases = T.menuGuide;
  return { home: label.home, top, ...phrases(list(groups), groups.length, list(modules), modules.length, label.administration) };
}
