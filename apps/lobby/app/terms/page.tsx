import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import en from "@/data/legal/terms.en";
import hi from "@/data/legal/terms.hi";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "SunQQ Terms of Service: Sun virtual currency, Game Keys, payments, refunds, prediction games and responsible play.",
  alternates: { canonical: "/terms" },
};

export default function Page() {
  return <LegalPage docs={{ en, hi }} kind="terms" />;
}
