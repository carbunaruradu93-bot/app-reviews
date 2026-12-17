import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";

// ⚠ Text legal de pornire: revizuiește-l înainte de lansare (vezi components/LegalPage.tsx)
export const metadata: Metadata = { alternates: { canonical: "/terms" }, title: "Terms of service", description: "Service scope, acceptable use and owner responsibilities." };

export default function Page() {
  return <LegalPage kind="terms" year={new Date().getFullYear()} />;
}
