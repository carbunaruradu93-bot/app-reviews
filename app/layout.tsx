import "./globals.css";
import type { Metadata } from "next";
import { I18nProvider, LangToggle } from "@/lib/i18n";
import { APP_DOMAIN, APP_NAME } from "@/lib/site-config";

export const metadata: Metadata = {
  metadataBase: new URL(APP_DOMAIN),
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description: "Collect customer feedback and Google reviews for your local business, and respond quickly.",
  applicationName: APP_NAME,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <I18nProvider>
          {/* Bara simplă pentru aplicație; site-ul public (/ , /privacy, /terms) are bara lui (vezi .site în CSS) */}
          <header className="top"><LangToggle /></header>
          <main>{children}</main>
        </I18nProvider>
      </body>
    </html>
  );
}
