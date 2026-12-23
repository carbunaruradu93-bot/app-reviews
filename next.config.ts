import type { NextConfig } from "next";

// Antete de securitate pentru toate rutele.
// CSP: Next.js pune scripturi inline (datele RSC + scriptul de temă din layout.tsx), deci script-src
// are nevoie de 'unsafe-inline'; varianta cu nonce ar face toate paginile statice dinamice.
// Protecția reală rămâne: fără surse externe în afară de Cloudflare Turnstile, fără framing,
// fără <object>, fără <base> sau formulare către alte domenii.
const isDev = process.env.NODE_ENV !== "production";

function supabaseOrigin(): string | null {
  try {
    const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return raw ? new URL(raw).origin : null;
  } catch {
    return null;
  }
}

function contentSecurityPolicy(): string {
  const supabase = [supabaseOrigin(), "https://*.supabase.co"].filter(Boolean).join(" ");
  const turnstile = "https://challenges.cloudflare.com";
  const directives: Record<string, string> = {
    "default-src": "'self'",
    "script-src": `'self' 'unsafe-inline' ${turnstile}${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src": "'self' 'unsafe-inline'",
    "img-src": `'self' data: blob: ${supabase}`,
    "font-src": "'self'",
    "connect-src": `'self' ${supabase} ${isDev ? "ws: wss:" : ""}`.trim(),
    "frame-src": turnstile,
    "worker-src": "'self' blob:",
    "frame-ancestors": "'none'",
    "object-src": "'none'",
    "base-uri": "'self'",
    "form-action": "'self'",
  };
  return Object.entries(directives).map(([k, v]) => `${k} ${v}`).join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Vercel trimite implicit max-age=63072000 fără includeSubDomains; acesta îl înlocuiește.
  // Toate subdomeniile e-kudos.com (inclusiv mail.) trebuie să servească HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
    return [
      { source: "/:path*", headers: securityHeaders },
      // Paginile clienților (linkuri private, din QR), panoul și autentificarea nu apar în căutări
      { source: "/r/:path*", headers: noindex },
      { source: "/dashboard/:path*", headers: noindex },
      { source: "/dashboard", headers: noindex },
      { source: "/login", headers: noindex },
      { source: "/reset-password", headers: noindex },
      { source: "/auth/:path*", headers: noindex },
      { source: "/alerts/:path*", headers: noindex },
    ];
  },
};

export default nextConfig;
