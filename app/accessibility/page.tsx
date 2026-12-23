import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { APP_NAME } from "@/lib/site-config";

// Textele sunt în lib/legal.ts → accessibility (EN/RO); vezi components/LegalPage.tsx
export const metadata: Metadata = {
  alternates: { canonical: "/accessibility" },
  title: "Accessibility",
  description: `Accessibility of ${APP_NAME}: our WCAG 2.1 / 2.2 AA target, current status, known limits and how to report a problem.`,
};

export default function Page() {
  return <LegalPage kind="accessibility" year={new Date().getFullYear()} />;
}
