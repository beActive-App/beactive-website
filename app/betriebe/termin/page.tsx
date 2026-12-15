import type { Metadata } from "next";
import { TerminSeiteRahmen } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Termin" };

export default function Page() {
  return <TerminSeiteRahmen />;
}
