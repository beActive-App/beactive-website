// Kleiner Gesundheitscheck für das Deployment: Sind die Variablen gesetzt,
// antwortet die Datenbankfunktion, ist der Mailversand konfiguriert?
//
// Die Adresse ist öffentlich. Deshalb steht in der Antwort nur „ok“ oder
// „fehler“ – keine Werte, keine Schlüssellänge, kein Fehlertext der
// Datenbank. Die Einzelheiten landen im Server-Log (Vercel → Logs).

import { IST_GESTARTET } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const key = (process.env.SUPABASE_ANON_KEY ?? "").trim();
  let url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;

  let events: "ok" | "fehler" | "nicht geprüft" = "nicht geprüft";
  if (url && key) {
    try {
      const res = await fetch(`${url}/rest/v1/rpc/get_website_events?p_limit=1`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: "no-store",
      });
      if (res.ok) events = "ok";
      else {
        events = "fehler";
        console.error("[Status] get_website_events: Antwort", res.status, await res.text().catch(() => ""));
      }
    } catch (fehler) {
      events = "fehler";
      console.error("[Status] get_website_events: Abruf fehlgeschlagen", fehler);
    }
  }

  const smtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

  return Response.json({
    konfiguration: url && key ? "ok" : "unvollständig",
    events,
    mailversand: smtp ? "ok" : "nicht eingerichtet",
    // Der Schalter steht in lib/site.ts (IM_APP_STORE), nicht in einer Variable.
    modus: IST_GESTARTET ? "gestartet (Store-Links)" : "vor dem Start (Warteliste)",
  });
}
