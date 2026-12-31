// A transaction that stays open, for what two people do at once with the permissions. It needs a real PostgreSQL (OIKSYS_TEST_PG_URL): the one in memory has
// one connection, where nobody ever waits for anybody.
/**
 * The next transaction that takes the lock of the permissions does everything and stays without ending until `go()`.
 * @param {{ shared?: boolean, turn?: number }} [o]  `shared`: one that only reads. `turn`: which one of them, the first unless it says another
 */
export function heldOpen(db, { shared = false, turn = 1 } = {}) {
  const lock = `SELECT pg_advisory_xact_lock${shared ? "_shared" : ""}(hashtext('bff.ajustes'))`, { tx } = db, reached = Promise.withResolvers(), go = Promise.withResolvers();
  db.tx = run => tx.call(db, async handle => {
    let mine = false;
    const answer = await run({ ...handle, query: (sql, ...more) => { mine ||= sql === lock && --turn === 0; return handle.query(sql, ...more); } });
    if (mine) { db.tx = tx; reached.resolve(); await go.promise; }
    return answer;
  });
  return { reached: reached.promise, go: go.resolve };
}
/** Whether that has ended in a moment. */
export const ended = (promise, ms = 400) => Promise.race([promise.then(() => true, () => true), new Promise(done => setTimeout(done, ms, false))]);
