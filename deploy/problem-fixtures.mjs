// Only for the disposable databases of the local examples.
import { randomUUID } from "node:crypto";
import { onWorkday } from "./calendar.mjs";

export async function seedProblems(db, first = []) {
  // The example calendar compresses nights into an hour and can return fractions of a millisecond.
  const now = Date.now(), ago = hours => Math.trunc(onWorkday(now - hours * 3_600_000));
  await db.tx(async tx => {
    await tx.run("DELETE FROM problems");
    await tx.run("DELETE FROM problem_receipts");
    await tx.run("DELETE FROM problem_deletions");
    for (const one of first) {
      const id = randomUUID(), messages = [one, ...one.answers ?? []], last = messages.at(-1);
      const state = messages.findLast(m => m.did);
      await tx.run(`INSERT INTO problems(id,author,kind,title,page,device,revision,seen,updated_at,solved_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9)`, [id, one.who, one.kind ?? "problem", one.title,
        one.page ?? null, one.device ?? null, messages.length, ago(last.hours), state?.did === "solved" ? ago(state.hours) : null]);
      for (const [index, m] of messages.entries())
        await tx.run(`INSERT INTO problem_messages(id,problem_id,revision,at,writer,writer_name,body,did)
          VALUES ($1,$2,$3,$4,$5,(SELECT name FROM identities WHERE user_id=$5),$6,$7)`,
        [randomUUID(), id, index + 1, ago(m.hours), m.who, m.text ?? "", m.did ?? null]);
    }
  });
}
