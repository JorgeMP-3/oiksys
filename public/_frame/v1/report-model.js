// OikSys frame v1 · Resultados: the decisions of the page that need no DOM. The figures and the comparison
// rules are today's (/results-model.js); here, only what to say when the report cannot be read and how the
// rows of a segment are named.

/** Why the report could not be read: "ended" (no session), "denied", "too-big" or "down". */
export function reportFailure(error) {
  if (error?.status === 401) return "ended";
  if (error?.status === 403) return "denied";
  if (error?.status === 409 && error?.code === "read_limit") return "too-big";
  return "down";
}

const name = (row, labels) => `${row.brand ?? labels.noBrand} · ${row.vehicle ?? labels.noVehicle}`;

/**
 * The three tables of a segment (a unit of a group or of a CRM source): by brand, by channel and by model.
 * @returns {{ brands: Row[], channels: Row[], models: Row[] }} with Row = { label, comparison }
 */
export function reportRows(segment, labels) {
  const rows = Array.isArray(segment?.table?.rows) ? segment.table.rows : [];
  const channels = [];
  for (const row of rows) {
    for (const [channel, comparison] of Object.entries(row.channels ?? {})) if (channel !== "total") channels.push({ label: `${name(row, labels)} · ${channel}`, comparison });
    if (row.meta) channels.push({ label: `${name(row, labels)} · Meta`, comparison: row.meta });
  }
  return {
    brands: rows.map((row) => ({ label: name(row, labels), comparison: row.channels?.total })),
    channels,
    models: (Array.isArray(segment?.models?.rows) ? segment.models.rows : []).map((row) => ({ label: `${row.brand ?? labels.noBrand} · ${row.model ?? labels.noModel} · ${row.vehicle ?? labels.noVehicle}`, comparison: row.channels?.total })),
  };
}
