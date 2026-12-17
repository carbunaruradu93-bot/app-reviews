import type { Metadata } from "next";
import { APP_NAME } from "@/lib/site-config";
import Landing from "./Landing";

// Pagină publică (middleware-ul protejează doar /dashboard). Statică: fără cookie-uri citite pe server.
export const metadata: Metadata = {
  title: { absolute: `${APP_NAME} · Feedback and review management for local businesses` },
  description: "Collect quick customer ratings and private feedback with a QR code, track scans and Google review clicks, and reply politely. Google review access stays open for every customer.",
};

export default function Home() {
  return <Landing year={new Date().getFullYear()} />;
}
