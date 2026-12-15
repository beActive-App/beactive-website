import type { Metadata } from "next";
import Passwort from "@/components/portal/Passwort";

export const metadata: Metadata = {
  title: "Passwort",
};

export default function Page() {
  return <Passwort />;
}
