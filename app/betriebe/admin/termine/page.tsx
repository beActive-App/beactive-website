import type { Metadata } from "next";
import { AdminTermineSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Termine verwalten" };

export default function Page() {
  return <AdminTermineSeite />;
}
