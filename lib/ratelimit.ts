/**
 * Einfache Bremse für die Mail-Formulare (Kontakt, Partner, Warteliste):
 * höchstens LIMIT Anfragen je Absender-Adresse und Formular in FENSTER_MS.
 *
 * Wichtig zu wissen: Der Zähler liegt nur im Arbeitsspeicher dieser einen
 * Server-Instanz. Vercel startet je nach Last mehrere Instanzen und wirft
 * sie auch wieder weg – jede zählt für sich und fängt bei null an. Das hier
 * hält also ein einfaches Skript auf, ist aber kein verlässlicher Schutz.
 * Der eigentliche Schutz ist eine Rate-Limit-Regel in der Vercel Firewall
 * für /api/kontakt, /api/partner und /api/warteliste.
 */

const LIMIT = 5;
const FENSTER_MS = 10 * 60 * 1000;
/** Obergrenze für gemerkte Absender, damit der Speicher nicht wächst. */
const MAX_EINTRAEGE = 5000;

type Eintrag = { anzahl: number; bis: number };

const zaehler = new Map<string, Eintrag>();

/**
 * Die Adresse des Absenders. Vercel setzt `x-real-ip` und `x-forwarded-for`
 * selbst und überschreibt, was der Absender mitschickt – deshalb kann man
 * sich hier nicht einfach eine andere Adresse geben. Lokal fehlen beide;
 * dann teilen sich alle einen Zähler.
 */
function absender(request: Request): string {
  const echt = request.headers.get("x-real-ip")?.trim();
  if (echt) return echt;
  const weitergeleitet = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return weitergeleitet || "unbekannt";
}

function raeumeAuf(jetzt: number) {
  for (const [schluessel, eintrag] of zaehler) {
    if (eintrag.bis <= jetzt) zaehler.delete(schluessel);
  }
  // Immer noch zu voll (sehr viele verschiedene Absender): die ältesten
  // Einträge gehen zuerst. Eine Map merkt sich die Reihenfolge des Einfügens.
  for (const schluessel of zaehler.keys()) {
    if (zaehler.size < MAX_EINTRAEGE) break;
    zaehler.delete(schluessel);
  }
}

/**
 * Zählt die Anfrage und gibt eine fertige 429-Antwort zurück, wenn das
 * Limit überschritten ist – sonst null. `formular` trennt die Zähler der
 * einzelnen Formulare voneinander.
 */
export function zuViele(request: Request, formular: string): Response | null {
  const jetzt = Date.now();
  const schluessel = `${formular}:${absender(request)}`;
  let eintrag = zaehler.get(schluessel);

  if (!eintrag || eintrag.bis <= jetzt) {
    if (zaehler.size >= MAX_EINTRAEGE) raeumeAuf(jetzt);
    eintrag = { anzahl: 0, bis: jetzt + FENSTER_MS };
    zaehler.set(schluessel, eintrag);
  }

  eintrag.anzahl += 1;
  if (eintrag.anzahl <= LIMIT) return null;

  const warten = Math.max(1, Math.ceil((eintrag.bis - jetzt) / 1000));
  return Response.json(
    { error: "Zu viele Anfragen. Bitte versuch es später noch einmal." },
    { status: 429, headers: { "Retry-After": String(warten) } },
  );
}
