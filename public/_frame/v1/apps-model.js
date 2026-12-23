// OikSys frame v1 · «Tus aplicaciones» in Inicio (#1441): the applications a person signs in to with their OikSys
// account, in this order. Plane is the first. Adding one is a row here plus, in the BFF, the session fields that say
// its state and the route that starts its connection.

/**
 * @typedef {{ id: string, name: string, connect: string, state: (session: object) => "connected" | "connect" | null }} ConnectableApp
 * `state` reads /auth/session: "connected" when this session already uses the application, "connect" when the person
 * can connect it themselves, null when neither (no link, an emergency session, a client while clients are off): the
 * application is then not listed.
 */

/** @type {ConnectableApp[]} */
export const CONNECTABLE = [
  { id: "plane", name: "Plane", connect: "/auth/plane/connect",
    state: (session) => (session.plane_connected === true ? "connected"
      : session.plane_connected === false && session.plane_connectable === true ? "connect" : null) },
];

/** The rows of the card for this session, in CONNECTABLE's order, without the ones that have nothing to offer. */
export function connectableApps(session, apps = CONNECTABLE) {
  return apps.map((app) => ({ id: app.id, name: app.name, connect: app.connect, state: app.state(session ?? {}) })).filter((app) => app.state);
}
