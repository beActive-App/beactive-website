import type { Metadata } from "next";
import Anmelden from "@/components/portal/Anmelden";

export const metadata: Metadata = { title: "Weiteres Konto anmelden" };

// Dieselbe Anmelde-Maske wie unter /betriebe/anmelden – nur dass hier schon
// jemand angemeldet ist und ein zweites Konto dazukommt.
export default function Page() {
  return <Anmelden weiteres />;
}
