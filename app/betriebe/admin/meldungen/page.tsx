import type { Metadata } from "next";
import { AdminMeldungenSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Meldungen" };

export default function Page() {
  return <AdminMeldungenSeite />;
}
