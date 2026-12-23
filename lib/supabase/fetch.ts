// `fetch` pentru clienții Supabase de pe server (server.ts, admin.ts, middleware, /api/feedback, /api/track).
// Fără limită, o bază de date blocată ținea cererea clientului deschisă până o oprea Vercel.
// Fără importuri (testat direct; folosit și în middleware, pe Edge).
//
// 10 s: puțin peste statement_timeout-ul rolurilor Supabase (8 s), deci o interogare lentă e oprită întâi de
// Postgres, cu eroarea ei, iar după abandonul nostru o scriere nu mai apucă, de regulă, să se salveze.
export const SUPABASE_TIMEOUT_MS = 10_000;

// Expirarea devine AbortError, nu TimeoutError: supabase-js reîncearcă de 3 ori un GET la TimeoutError (~47 s).
// Mesajul e un cod fix; rutele îl tratează ca pe orice eroare de citire / salvare și nu îl trimit în browser.
export const timedFetch = (ms: number, f?: typeof fetch): typeof fetch => async (input, init) => {
  const limit = AbortSignal.timeout(ms);
  const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
  try {
    return await (f ?? fetch)(input, { ...init, signal });
  } catch (e) {
    if (limit.aborted && !init?.signal?.aborted) throw new DOMException("supabase_timeout", "AbortError");
    throw e;
  }
};

export const supabaseFetch = timedFetch(SUPABASE_TIMEOUT_MS);
