import type { NextConfig } from "next";

// Schutz-Header für jede Antwort der Website.
//  – nosniff: Der Browser rät den Dateityp nicht selbst.
//  – Referrer-Policy: Fremde Seiten erfahren nur die Domain, nicht den Pfad.
//  – X-Frame-Options / frame-ancestors: Die Seite lässt sich nirgends in
//    einen Rahmen einbetten (Schutz vor untergeschobenen Klicks, gerade im
//    Unternehmensbereich). Beide sagen dasselbe; ältere Browser kennen nur
//    den ersten.
//
// Die Content-Security-Policy enthält bewusst NUR frame-ancestors. Eine
// vollständige CSP (script-src, connect-src …) müsste jede fremde Adresse
// kennen (Supabase samt Realtime und Bildern, Ortssuche, Schriften) und die
// Inline-Skripte von Next.js erlauben – das gehört erst im Browser geprüft,
// sonst steht die Seite still.
const SICHERHEITS_HEADER = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SICHERHEITS_HEADER }];
  },
};

export default nextConfig;
