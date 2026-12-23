import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { APP_DESCRIPTION, APP_DOMAIN, APP_NAME } from "@/lib/site-config";

// Imaginea de previzualizare (Open Graph) pentru linkurile distribuite (WhatsApp, Facebook, LinkedIn).
// Generată o singură dată la build; textul e în engleză, ca restul metadatelor.
export const alt = `${APP_NAME}: ${APP_DESCRIPTION}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Satori nu citește variabile CSS și nici woff2: culorile temei deschise (app/tokens.css) și titlul ca .ttf
const C = { paper: "#f2eee9", ink: "#1d1614", soft: "#4a403b", coral: "#e7441e" };

export default async function OpengraphImage() {
  const [icon, font] = await Promise.all([
    readFile(join(process.cwd(), "app/icon.svg")),
    readFile(join(process.cwd(), "app/fonts/bricolage-grotesque-og.ttf")),
  ]);
  const iconSrc = `data:image/svg+xml;base64,${icon.toString("base64")}`;
  const host = APP_DOMAIN.replace(/^https?:\/\//, "");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column",
        padding: "72px 84px", background: C.paper, color: C.ink, fontFamily: "Bricolage" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 48, letterSpacing: -1 }}>
          <img src={iconSrc} width={72} height={72} alt="" />
          {APP_NAME}
        </div>
        <div style={{ marginTop: 56, fontSize: 122, lineHeight: 0.98, letterSpacing: -3, maxWidth: 1000 }}>Give every customer a say.</div>
        <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 22, fontSize: 34, color: C.soft }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ width: 52, height: 11, borderRadius: 2, background: C.coral }} />
            <div style={{ width: 52, height: 11, borderRadius: 2, background: C.coral }} />
          </div>
          {host}
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Bricolage", data: font, weight: 400, style: "normal" }] },
  );
}
