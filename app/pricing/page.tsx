import type { Metadata } from "next";
import Pricing from "./Pricing";
import { APP_NAME } from "@/lib/site-config";
import { PLANS } from "@/lib/plans";

// Pagina publică de prețuri: statică, EN la prima randare; planurile vin din lib/plans.ts
export const metadata: Metadata = {
  alternates: { canonical: "/pricing" },
  title: "Pricing",
  description: `${APP_NAME} plans: Start at ${PLANS.start.priceRon} RON and Pro at ${PLANS.pro.priceRon} RON per month, final prices, with a free trial.`,
};

export default function Page() {
  return <Pricing year={new Date().getFullYear()} />;
}
