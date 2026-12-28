/**
 * Gives the list «Clientes» with every client, as most companies have it: without the list no application by client gives
 * anything (docs/contracts/oiksys-permisos-v1.md). It goes under the panel, so the versions that a test counts do not move.
 * @param {{ roles?: string[], people?: string[] }} who
 */
export async function wholeList(db, { roles = [], people = [] }) {
  for (const role of roles) await db.run("INSERT INTO permisos_rol VALUES ($1,'clientes','leer','\"*\"','test',0)", [role]);
  for (const id of people) await db.run("INSERT INTO permisos_persona VALUES ($1,'clientes','leer','\"*\"','test',0)", [id]);
}
