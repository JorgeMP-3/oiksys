// What each area has left today, in Madrid. One for everything that a command starts: its scenes, its servers and the
// agents that come back. Three limits, and a model starts only if there is room in all of them:
//   starts    every turn, whoever asks for it and however it ends
//   writes    what its agent asks, answers and closes. A turn that starts has one kept, so it can always answer
//   errands   what a person writes to their own agent. They are also starts
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
export const LIMITS = { starts: 20, writes: 20, errands: 10 };

export function openBudget({ now = Date.now, ...limits } = {}) {
  const max = { ...LIMITS, ...limits }, days = new Map();
  const of = (area, date) => { const key = `${area} ${date}`; if (!days.has(key)) days.set(key, { starts: 0, writes: 0, errands: 0, kept: 0 }); return days.get(key); };
  const look = area => {
    const date = day.format(now()), used = of(area, date);
    return { day: date, ...Object.fromEntries(Object.keys(LIMITS).map(name => [name, { limit: max[name], remaining: Math.max(0, max[name] - used[name]) }])) };
  };
  return {
    look,
    /** One start. `left` is what the server says its own limit of writes leaves. Answers what ran out in `why`, or the day of the write that is kept. */
    start(area, { left = Infinity, errand = false } = {}) {
      const { day: date, ...quota } = look(area), used = of(area, date);
      const why = quota.starts.remaining < 1 ? "starts" : Math.min(left, max.writes - used.writes) - used.kept < 1 ? "writes" : errand && quota.errands.remaining < 1 ? "errands" : null;
      if (!why) { used.starts++; used.kept++; if (errand) used.errands++; }
      return { why, kept: why ? null : date, quota: look(area) };
    },
    /** One write, before it is made. `kept` is the day of the one this turn has kept, if it has not used it. */
    write(area, kept = null) {
      const { day: date } = look(area), used = of(area, date), own = kept === date;
      if (!own && used.writes + used.kept >= max.writes) return { ok: false, quota: look(area) };
      if (own) used.kept--;
      used.writes++;
      return { ok: true, day: date, quota: look(area) };
    },
    /** The server refused that write. `kept`: the turn goes on and keeps it. */
    undo(area, date, kept = false) { const used = of(area, date); used.writes--; if (kept) used.kept++; },
    /** A start that spent nothing: no program ran, or its account had no room. `date` is the day it was counted in. */
    back(area, date, errand = false) { const used = of(area, date); used.starts--; if (errand) used.errands--; return look(area); },
    /** The turn ended without using the write it kept. */
    free(area, date) { of(area, date).kept--; },
    /** What another process remembers of this day, after coming back. The highest counts. */
    remember(area, { day: date, ...quota }) { const used = of(area, date); for (const name of Object.keys(LIMITS)) used[name] = Math.max(used[name], quota[name].limit - quota[name].remaining); },
  };
}
