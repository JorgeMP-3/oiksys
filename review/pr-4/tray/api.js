// The same invented tray and the same server for both: item 3 fails.
export const items = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, title: `Tarea inventada ${i + 1}`, client: i % 2 ? "Concesionario Norte" : "Grupo Ejemplo Sur", due: `2026-12-${20 + i}` }));
export const send = (id) => new Promise((ok, fail) => setTimeout(() => (id === 3 ? fail(new Error("503")) : ok()), 150));
