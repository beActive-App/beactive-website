import type { Metadata } from "next";
import { ProfilSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Profil" };

export default function Page() {
  return <ProfilSeite />;
}
