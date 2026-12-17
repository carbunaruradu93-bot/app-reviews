import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { APP_NAME } from "@/lib/site-config";

// Textele sunt în lib/i18n.tsx → terms (EN/RO); vezi components/LegalPage.tsx
export const metadata: Metadata = {
  alternates: { canonical: "/terms" },
  title: "Terms of Service",
  description: `Terms for using ${APP_NAME}: the service, account and Google authorization, owner-approved replies, Google review policies (no review gating), acceptable use and liability.`,
};

export default function Page() {
  return <LegalPage kind="terms" year={new Date().getFullYear()} />;
}
