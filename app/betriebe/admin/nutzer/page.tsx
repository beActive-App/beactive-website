import type { Metadata } from "next";
import { AdminNutzerSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Nutzer verwalten" };

export default function Page() {
  return <AdminNutzerSeite />;
}
