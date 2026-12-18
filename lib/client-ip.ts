// IP-ul clientului pentru limitele per IP din app/api/feedback și app/api/track (și remoteip la Turnstile).
// Fără importuri „@/”, ca să poată fi testat direct (tests/*.test.mjs).
//
// Ordinea: x-real-ip (pe Vercel îl setează platforma = IP-ul care s-a conectat; DNS-ul Cloudflare e
// „DNS only”, deci acesta e chiar clientul), apoi primul IP valid din x-forwarded-for (dev local,
// alte gazde), altfel null. Pe Vercel cele două coincid, deci ordinea nu schimbă nimic acolo.
// ⚠ Dacă proxy-ul Cloudflare (norul portocaliu) e pornit vreodată, x-real-ip devine IP-ul Cloudflare:
// atunci citiți întâi `cf-connecting-ip` (și doar de la IP-uri Cloudflare), altfel toți clienții
// ajung în aceeași limită.

type HeaderSource = { get(name: string): string | null };

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
// Verificare de formă, nu completă: doar hex și „:” (opțional un IPv4 la coadă), 2–39+ caractere
const IPV6 = /^(?=.*:)[0-9a-f:]{2,39}(:(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})?$/i;

export function normalizeIp(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  if (!s || s.length > 64) return null;
  // „[::1]:3000” sau „1.2.3.4:5678” (unele proxy-uri adaugă portul)
  const bracket = /^\[([^\]]+)\](:\d+)?$/.exec(s);
  if (bracket) s = bracket[1];
  else if (/^[\d.]+:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(":"));
  s = s.replace(/%[0-9a-z]+$/i, ""); // zona IPv6 (fe80::1%eth0)
  if (IPV4.test(s)) return s;
  if (IPV6.test(s)) return s.toLowerCase();
  return null;
}

export function clientIp(headers: HeaderSource): string | null {
  const real = normalizeIp(headers.get("x-real-ip"));
  if (real) return real;
  const fwd = headers.get("x-forwarded-for");
  if (fwd) {
    for (const part of fwd.split(",").slice(0, 20)) {
      const ip = normalizeIp(part);
      if (ip) return ip;
    }
  }
  return null;
}

// Cheia pentru limitele per IP: fără IP, toți cei fără IP împart un singur contor (sigur, nu blocant)
export const ipKey = (headers: HeaderSource): string => clientIp(headers) ?? "unknown";
