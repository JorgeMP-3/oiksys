// The same list in Administración, Aplicaciones and the departure guide.
// A card is a possible reminder. For a particular person only the server's selection applies.
import D from "./es-departures.js";

export const programName = app => app.name || (app.id === "vault" ? D.account : D.mail);
export const outside = app => app.kind !== "integrated";

export function departurePrograms(shared = [], cards = []) {
  const all = [...shared, ...cards];
  return { all, closed: all.filter(app => !outside(app)), open: all.filter(outside) };
}

// Only for administrators. Neither the guide nor the footer needs anyone's departure history.
export async function readDepartureSummary(read) {
  const data = await read("/api/admin/departures?catalogue=1").catch(() => null);
  if (data?.schema_version !== "oiksys.departures.v1" || !Array.isArray(data.catalogue) || !Array.isArray(data.cards)) return null;
  const { open } = departurePrograms(data.catalogue, data.cards);
  return D.summary(open.filter(app => !app.personalKey).map(programName), open.filter(app => app.personalKey).map(programName));
}
