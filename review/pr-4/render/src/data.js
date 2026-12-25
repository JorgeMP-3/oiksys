// the same page helpers the portal uses, from its own source
export { myClientsOf, matching } from "/srv/oiksys/public/_frame/v1/clients-model.js";
export const load = () => fetch("/api/bff/v1/my-clients", { credentials: "same-origin", cache: "no-store" }).then(r => r.json());
