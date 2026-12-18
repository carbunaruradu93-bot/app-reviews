// Limită simplă cu fereastră fixă, în memoria instanței (fiecare instanță serverless are propria hartă).
// Doar o primă barieră pentru app/api/feedback și app/api/track; limitele din baza de date rămân
// protecția principală. Fără importuri „@/” (testat direct).
export function windowLimiter(limit: number, windowMs: number, maxKeys = 5000) {
  const hits = new Map<string, { n: number; reset: number }>();
  return function limited(key: string, now: number = Date.now()): boolean {
    if (hits.size > maxKeys) {
      for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
      if (hits.size > maxKeys) hits.clear();
    }
    const h = hits.get(key);
    if (!h || h.reset <= now) { hits.set(key, { n: 1, reset: now + windowMs }); return false; }
    h.n += 1;
    return h.n > limit;
  };
}
