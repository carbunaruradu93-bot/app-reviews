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

// Cheia pentru limitele per IP (SEC-004): IPv4 așa cum e; IPv4 mapat în IPv6 (::ffff:1.2.3.4) ca IPv4;
// IPv6 redus la prefixul /64 (un abonat primește de obicei un /64 întreg, deci rotirea adreselor din
// el nu ocolește limita). Un IPv6 cu formă ciudată rămâne întreg.
export function ipLimitKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped && IPV4.test(mapped[1])) return mapped[1];
  if (!ip.includes(":") || /\./.test(ip)) return ip;
  const halves = ip.toLowerCase().split("::");
  if (halves.length > 2) return ip;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return ip;
  const groups = [...head, ...Array(fill).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return ip;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

// Cheia pentru limitele per IP: fără IP, toți cei fără IP împart un singur contor (sigur, nu blocant).
// ⚠ De verificat pe Vercel (live): un x-real-ip / x-forwarded-for trimis de client nu trebuie să
// înlocuiască valoarea pusă de platformă (curl -H 'x-real-ip: 1.2.3.4' de câteva ori până la 429).
export const ipKey = (headers: HeaderSource): string => {
  const ip = clientIp(headers);
  return ip ? ipLimitKey(ip) : "unknown";
};
