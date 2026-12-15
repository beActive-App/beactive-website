import type { Metadata } from "next";
import PortalProvider from "@/components/portal/PortalProvider";

// Der Unternehmensbereich: Betriebe melden sich hier an und pflegen Profil,
// Termine und Angebote im Browser – dieselben Daten wie in der App.
//
// Diese Datei läuft auf dem Server und reicht nur die Adresse der Datenbank
// und den öffentlichen Schlüssel weiter (derselbe, der in der App steckt; er
// erlaubt nur, was die Datenbank freigibt). Alles Weitere passiert im Browser.

export const metadata: Metadata = {
  title: { default: "Unternehmensbereich", template: "%s – BeActive für Betriebe" },
  // Persönliche Seiten gehören nicht in Suchmaschinen. Anmelden und
  // Registrieren heben das für sich wieder auf.
  robots: { index: false, follow: false },
};

function datenbankZugang() {
  const anonKey = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  let url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  return { url, anonKey };
}

export default function BetriebeLayout({ children }: { children: React.ReactNode }) {
  const { url, anonKey } = datenbankZugang();
  return (
    <PortalProvider url={url} anonKey={anonKey}>
      {children}
    </PortalProvider>
  );
}
