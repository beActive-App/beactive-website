import type { Metadata } from "next";
import Registrieren from "@/components/portal/Registrieren";

export const metadata: Metadata = {
  title: "Betrieb registrieren",
  description: "Euren Betrieb kostenlos bei beActive registrieren – Profil anlegen, Termine und Angebote einstellen, direkt im Browser.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/betriebe/registrieren" },
};

export default function Page() {
  return <Registrieren />;
}
