import type { Metadata } from "next";
import { UebersichtSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Übersicht" };

export default function Page() {
  return <UebersichtSeite />;
}
