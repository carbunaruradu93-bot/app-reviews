import "./globals.css";
import { I18nProvider, LangToggle } from "@/lib/i18n";

export const metadata = { title: "Reviews", description: "Collect reviews and respond to them quickly" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <I18nProvider>
          <header className="top"><LangToggle /></header>
          <main>{children}</main>
        </I18nProvider>
      </body>
    </html>
  );
}
