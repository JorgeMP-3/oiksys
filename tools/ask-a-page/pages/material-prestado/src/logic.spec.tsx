import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { Outside } from "./App";
import es from "./es";
import { addDays, inPlace, out, type Lent } from "./logic";

const today = "2026-12-30";
const loan = (id: string, what: string, values: Partial<Lent> = {}): Lent => ({ id, what, who: "Nora", from: "2026-12-28", until: null, back: null, ...values });

it("puts first what is late, and last what has no day", () => {
  const loans = [loan("1", "Disco"), loan("2", "Cámara", { until: "2027-01-08" }), loan("3", "Proyector", { until: "2026-12-29" }), loan("4", "Foco", { back: "2026-12-29" })];
  expect(out(loans).map((one) => one.id)).toEqual(["3", "2", "1"]);
  const html = renderToString(<Outside loans={out(loans)} today={today} change={async () => {}} remove={async () => {}} />);
  expect(html.indexOf("Tenía que volver ayer")).toBeGreaterThan(0);
  expect(html.indexOf("Proyector")).toBeLessThan(html.indexOf("Cámara"));
});

it("says once what is at the agency, and not what went out again", () => {
  const loans = [loan("1", "Foco", { back: "2026-12-20" }), loan("2", "foco ", { back: "2026-12-22" }), loan("3", "Trípode", { back: "2026-12-21" }), loan("4", "trípode")];
  expect(inPlace(loans).map((one) => one.id)).toEqual(["2"]);
});

it("says the days as people do", () => {
  expect([0, 1, -1, 3, 9].map((n) => es.due(addDays(today, n), today))).toEqual(["Vuelve hoy", "Vuelve mañana", "Tenía que volver ayer", "Vuelve el sábado", "Vuelve el 8 de enero"]);
  expect(es.due(null, today)).toBe("Sin día de vuelta");
});
