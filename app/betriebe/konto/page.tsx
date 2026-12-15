import type { Metadata } from "next";
import { KontoSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Konto" };

export default function Page() {
  return <KontoSeite />;
}
