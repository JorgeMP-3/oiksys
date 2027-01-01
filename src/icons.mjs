// The icons of the portal. The menu asks by the `icon` of each section of the role matrix, and an application by its
// id in the catalogue (`appIcon`): the ones with a page in the menu have the menu's drawing.
// A stroke of 1.7 over 24 × 24; colour with currentColor.
export const ICONS = {
  home: '<path d="M4 11 12 4.5 20 11"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4M7.5 13h3v3h-3zM14 13.5h3M14 16.5h3"/>',
  results: '<path d="M4 20h16"/><path d="M7 16v-4M12 16V8M17 16v-6"/>',
  boards: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17M9.2 9v10.5M14.8 9v10.5"/>',
  ads: '<path d="M4 10.5v3h3l6 4.5v-12L7 10.5z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',
  team: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.3"/><path d="M15.8 14.5a4.5 4.5 0 0 1 4.7 5"/>',
  tray: '<path d="M3.5 13.5 6.5 5h11l3 8.5v5.5h-17z"/><path d="M3.5 13.5H8.5a3.5 3.5 0 0 0 7 0h5"/>',
  clients: '<path d="M3 6a1.5 1.5 0 0 1 1.5-1.5H10L12.5 7h7A1.5 1.5 0 0 1 21 8.5v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M3 10h18"/>',
  shop: '<path d="M4 9.5 5.5 4.5h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 11.5v8h13v-8M10 19.5v-4.5h4v4.5"/>',
  paw: '<ellipse cx="9" cy="5.6" rx="1.75" ry="2.35" transform="rotate(-12 9 5.6)"/><ellipse cx="15" cy="5.6" rx="1.75" ry="2.35" transform="rotate(12 15 5.6)"/><ellipse cx="4.3" cy="10.5" rx="1.65" ry="2.2" transform="rotate(-24 4.3 10.5)"/><ellipse cx="19.7" cy="10.5" rx="1.65" ry="2.2" transform="rotate(24 19.7 10.5)"/><path d="M12 10.8c-2.1 0-3.1 2.3-5.3 4.9C4.8 18 6.4 21 9 20.3c2.4-.7 3.6-.7 6 0 2.6.7 4.2-2.3 2.3-4.6C15.1 13.1 14.1 10.8 12 10.8Z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4m8-4v4M8 14h.1m3.9 0h.1m3.9 0h.1M8 17.3h.1m3.9 0h.1"/>',
  accounts: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17"/>',
  studio: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="m10 8 4 2.5-4 2.5zM8 20h8"/>',
  paid: '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 8.6a4 4 0 1 0 0 6.8M7.5 11h5M7.5 13.2h5"/>',
  agile: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  administration: '<path d="M6.5 3.5h11v17l-2.75-1.8L12 20.5l-2.75-1.8L6.5 20.5z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
  webs: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  guides: '<path d="M5 4.5h9.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z"/><path d="M5 16.5a3 3 0 0 1 3-3h9.5M9 8.5h5"/>',
  news: '<rect x="3.5" y="5" width="13" height="14" rx="1.5"/><path d="M16.5 9h3v8.5a1.5 1.5 0 0 1-3 0M7 9h6M7 12.5h6M7 16h4"/>',
  connections: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
  issues: '<path d="M5 20.5V4.5h11l-2 4 2 4H5"/>',
  out: '<path d="M10 5H5v14h14v-5"/><path d="M14 5h5v5M19 5l-8 8"/>',
  plane: '<path d="m4 6.5 1.5 1.5L8 5.5M4 12.5 5.5 14 8 11.5M4 18.5 5.5 20 8 17.5"/><path d="M11 7h9M11 13h9M11 19h9"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7.5 8 6 8-6"/>',
  channel: '<path d="M10 4 8 20M16 4l-2 16M4.5 9h16M3.5 15h16"/>',
  design: '<circle cx="9" cy="9" r="5.5"/><rect x="11" y="11" width="9.5" height="9.5" rx="1.5"/>',
  vault: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2.5"/>',
  task: '<path d="M9 6.2H5.5V20h13V6.2H15"/><path d="M9 4h6v4H9z"/><path d="M9 12.4h6M9 15.9h4"/>',
  piece: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="m3.5 16 4.6-4.4 3.6 3.4 3.2-3 5.6 5"/><circle cx="15.6" cy="8.8" r="1.3"/>',
  source: '<ellipse cx="12" cy="6" rx="7.5" ry="2.5"/><path d="M4.5 6v12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5V6M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5"/>',
};

/** The drawing of each application, by its id: those of the catalogue, and then those that come with OikSys (`deploy/`). */
export const APP_ICONS = {
  plane: "plane", anuncios: "ads", crm: "results", tableros: "boards", administracion: "administration",
  mcp: "connections", correo: "mail", vault: "vault", clickup: "source", webs: "webs", issues: "issues",
  "plane-tasks": "task", appointments: "calendar", campaigns: "piece", adverts: "ads", mail: "mail", slack: "channel", canva: "design",
};

/** The name of the drawing of an installed application: the one its company chose, the one it has here, or the generic one. Always one of these. */
export const applicationIcon = (id, chosen) =>
  (typeof chosen === "string" && Object.hasOwn(ICONS, chosen) ? chosen : Object.hasOwn(APP_ICONS, id) ? APP_ICONS[id] : "apps");

/** The icon of an application for a page the build paints. An application without one gets the generic drawing. */
export const appIcon = (id) => `<svg class="ok-ic ok-app-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[APP_ICONS[id] ?? "apps"]}</svg>`;
