import type { Metadata } from "next";
import { AdminStartSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Admin" };

export default function Page() {
  return <AdminStartSeite />;
}
