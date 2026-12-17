import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { APP_NAME } from "@/lib/site-config";

// Textele sunt în lib/legal.ts → privacy (EN/RO); vezi components/LegalPage.tsx
export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy Policy",
  description: `How ${APP_NAME} collects, uses and protects personal data, our Google API Services Limited Use disclosure, subprocessors, retention and your GDPR rights.`,
};

export default function Page() {
  return <LegalPage kind="privacy" year={new Date().getFullYear()} />;
}
