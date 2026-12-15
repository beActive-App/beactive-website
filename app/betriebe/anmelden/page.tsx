import type { Metadata } from "next";
import Anmelden from "@/components/portal/Anmelden";

export const metadata: Metadata = {
  title: "Anmelden für Betriebe",
  description: "Anmelden im Unternehmensbereich von BeActive: Profil, Termine und Angebote eures Betriebs im Browser pflegen.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/betriebe/anmelden" },
};

export default function Page() {
  return <Anmelden />;
}
