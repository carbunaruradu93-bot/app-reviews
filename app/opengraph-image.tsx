import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { APP_DESCRIPTION, APP_DOMAIN, APP_NAME } from "@/lib/site-config";

// Imaginea de previzualizare (Open Graph) pentru linkurile distribuite (WhatsApp, Facebook, LinkedIn).
// Generată o singură dată la build; textul e în engleză, ca restul metadatelor.
export const alt = `${APP_NAME}: ${APP_DESCRIPTION}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const icon = await readFile(join(process.cwd(), "app/icon.svg"));
  const iconSrc = `data:image/svg+xml;base64,${icon.toString("base64")}`;
  const host = APP_DOMAIN.replace(/^https?:\/\//, "");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center",
        padding: "80px 96px", background: "#f3f6f4", color: "#14232b", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <img src={iconSrc} width={112} height={112} alt="" />
          <div style={{ fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>{APP_NAME}</div>
        </div>
        <div style={{ marginTop: 40, fontSize: 44, lineHeight: 1.3, maxWidth: 960, color: "#2d3f47" }}>{APP_DESCRIPTION}</div>
        <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 16, fontSize: 32, color: "#1f6f5c", fontWeight: 600 }}>
          <div style={{ width: 56, height: 8, borderRadius: 4, background: "#1f6f5c" }} />
          {host}
        </div>
      </div>
    ),
    size,
  );
}
