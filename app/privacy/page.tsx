import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";

// ⚠ Text legal de pornire: revizuiește-l înainte de lansare (vezi components/LegalPage.tsx)
export const metadata: Metadata = { alternates: { canonical: "/privacy" }, title: "Privacy policy", description: "What data we collect, how it is used and stored, and how to request deletion." };

export default function Page() {
  return <LegalPage kind="privacy" year={new Date().getFullYear()} />;
}
