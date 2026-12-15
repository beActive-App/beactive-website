import type { Metadata } from "next";
import { AutomatikSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Automatische Einträge" };

export default function Page() {
  return <AutomatikSeite />;
}
