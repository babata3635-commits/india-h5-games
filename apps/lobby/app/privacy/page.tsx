import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import en from "@/data/legal/privacy.en";
import hi from "@/data/legal/privacy.hi";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How KHELO24 collects, uses and protects your personal data under India's DPDP Act, 2023.",
  alternates: { canonical: "/privacy" },
};

export default function Page() {
  return <LegalPage docs={{ en, hi }} kind="privacy" />;
}
