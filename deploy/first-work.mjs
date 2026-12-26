// What an invented company without Plane already had to do when it opens. From here on, the portal keeps it as in any
// installation (oiksys-work-storage-v1.md).
import { randomUUID } from "node:crypto";
import { workDay } from "../src/work.mjs";
import { workday } from "./calendar.mjs";

/**
 * @param {{ title: string, note?: string, client?: string, due?: number, by: string, to?: string }[]} items
 *   `by` wrote it and `to` has it, or whoever wrote it. `due` is counted in days from today, on days of work.
 * @param {{ saturdays?: boolean }} [open]  when the company works (calendar.mjs)
 */
export async function firstWork(db, items, open) {
  const today = workDay(Date.now());
  for (const { title, note = "", client = null, due = null, by, to = by } of items)
    await db.run(`INSERT INTO work_todos (id,title,note,client_id,due,assignee_id,created_by,changed_by,assigned_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$7)`, [randomUUID(), title, note, client, due === null ? null : workday(today, due, open), to, by]);
}
