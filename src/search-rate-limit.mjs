const MAX_SESSIONS = 10000;

/** Says yes to `burst` at once and to `perSecond` after that, for each identifier. */
export function searchRateLimit(now = Date.now, { burst: BURST = 10, perSecond = 5 } = {}) {
  const REFILL_PER_MS = perSecond / 1000, IDLE_MS = BURST / REFILL_PER_MS;
  const sessions = new Map();
  return id => {
    const time = now();
    let bucket = sessions.get(id);
    if (bucket && time - bucket.time >= IDLE_MS) { sessions.delete(id); bucket = undefined; }
    if (!bucket) {
      if (sessions.size >= MAX_SESSIONS) {
        for (const [key, value] of sessions) if (time - value.time >= IDLE_MS) sessions.delete(key);
        if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
      }
      bucket = { tokens: BURST, time };
      sessions.set(id, bucket);
    }
    else { sessions.delete(id); sessions.set(id, bucket); }
    bucket.tokens = Math.min(BURST, bucket.tokens + Math.max(0, time - bucket.time) * REFILL_PER_MS);
    bucket.time = time;
    if (bucket.tokens < 1) return false;
    bucket.tokens--;
    return true;
  };
}
