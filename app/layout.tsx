import "./globals.css";
import type { Metadata } from "next";
import { I18nProvider } from "@/lib/i18n";
import { APP_DESCRIPTION, APP_DOMAIN, APP_NAME } from "@/lib/site-config";
import TopBar from "@/components/TopBar";
import { fontVars } from "./fonts";

export const metadata: Metadata = {
  metadataBase: new URL(APP_DOMAIN),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  openGraph: { siteName: APP_NAME, title: APP_NAME, description: APP_DESCRIPTION, type: "website", url: APP_DOMAIN },
  twitter: { card: "summary_large_image", title: APP_NAME, description: APP_DESCRIPTION },
};

// Rulează înainte de primul paint: aplică tema salvată, ca să nu apară „flash” de temă greșită
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <I18nProvider>
          {/* Bara simplă pentru aplicație; site-ul public (/ , /privacy, /terms) are bara lui (vezi .site în CSS) */}
          <TopBar />
          <main>{children}</main>
        </I18nProvider>
      </body>
    </html>
  );
}
