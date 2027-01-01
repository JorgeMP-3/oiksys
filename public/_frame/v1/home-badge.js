// Only loaded behind another window. Use the same sources and grouping as Inicio, without the page, its
// panels, drafts or read receipts. There is no finger on the list, so late rows can always join it.
import { homeReads } from "./home-reads.js";
import { createHome } from "./home-state.js";
import { createLater } from "./later.js";

export async function backgroundHome({ data, read, pages }) {
  const { sources } = homeReads({ data, read, pages });
  const home = createHome({ sources, timeZone: data.time_zone, address: { search: () => "" },
    later: createLater({ person: data.person.id }).is, calm: () => true });
  await home.start();
  return home;
}
