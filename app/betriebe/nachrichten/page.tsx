import type { Metadata } from "next";
import { NachrichtenSeite } from "@/components/portal/Seiten";

export const metadata: Metadata = { title: "Nachrichten" };

export default function Page() {
  return <NachrichtenSeite />;
}
