import { expect, it } from "vitest";
import { clientsOf, sheetsOf } from "./data";

it("puts the labels in the order of the shelf, and starts another sheet when one is full", () => {
  const clients = clientsOf({ schema_version: "oiksys.bff-clientes.v1", clients: [{ id: "2", name: "Librería" }, { id: "3", name: "Obrador" }, { id: "1", name: "Ágora" }] } as never);
  expect(clients.map((c) => c.id)).toEqual(["1", "2", "3"]);
  const many = Array.from({ length: 13 }, (_, i) => ({ id: String(i), name: `Client ${i}` }));
  expect(sheetsOf(many, "cover").map((sheet) => sheet.length)).toEqual([12, 1]);
  expect(sheetsOf(many, "spine").map((sheet) => sheet.length)).toEqual([3, 3, 3, 3, 1]);
  expect(sheetsOf([], "cover")).toEqual([]);
});
