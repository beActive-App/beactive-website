// Anfragen im Namen eines gemerkten Kontos, das gerade NICHT aktiv ist.
//
// Der Supabase-Client im Browser spricht immer für das aktive Konto. Für
// die anderen (Token erneuern, prüfen, abmelden, Ungelesenes zählen) gehen
// die Anfragen hier direkt an den Server – jeweils mit dem Token des
// betreffenden Kontos aus dem Tresor. Am aktiven Konto ändert das nichts.

import { ersetzeTokens, tokensVon, type KontoTokens } from './tresor'

export type Zugang = { url: string; anonKey: string }

/**
 * 'weg': Der Server kennt diese Anmeldung nicht mehr (Passwort geändert,
 * überall abgemeldet, Konto gesperrt). 'spaeter': gerade nicht erreichbar –
 * die Anmeldung kann noch gültig sein.
 */
export type TokenErgebnis = ({ art: 'ok' } & KontoTokens) | { art: 'weg' } | { art: 'spaeter' }

// Entschieden wird danach, was der Server als Grund nennt, nicht nur nach
// der Status-Zahl: Ein gemerktes Konto zu Unrecht zu entfernen kostet
// seinen Besitzer ein Passwort.
const WEG = new Set([
  'session_not_found',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'user_not_found',
  'user_banned',
  'bad_jwt',
])

async function istWeg(antwort: Response): Promise<boolean> {
  if (![400, 401, 403].includes(antwort.status)) return false
  try {
    const daten = (await antwort.json()) as { error_code?: string; code?: string | number; msg?: string; message?: string }
    const code = daten.error_code ?? (typeof daten.code === 'string' ? daten.code : '')
    if (WEG.has(code)) return true
    // Ältere Server antworten ohne Code.
    return /refresh token/i.test(`${daten.msg ?? ''} ${daten.message ?? ''}`)
  } catch {
    return false
  }
}

/**
 * Bricht eine Anfrage nach zehn Sekunden ab. Ohne Grenze hielte eine
 * hängende Verbindung die Sperre unten fest – und kein Tab könnte mehr wechseln.
 */
function zeitlimit(): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(10_000) : undefined
}

function kopf(z: Zugang, zugangsToken?: string): HeadersInit {
  return {
    apikey: z.anonKey,
    'Content-Type': 'application/json',
    ...(zugangsToken ? { Authorization: `Bearer ${zugangsToken}` } : {}),
  }
}

/** Führt `arbeit` aus, während kein anderer Tab dasselbe tut. */
async function nacheinander<T>(arbeit: () => Promise<T>): Promise<T> {
  // Web Locks: Der Browser lässt immer nur einen Tab gleichzeitig hinein.
  // Zwei Tabs, die dasselbe Token erneuern, würden sich sonst gegenseitig
  // die Anmeldung zerstören (ein Erneuerungs-Token gilt nur einmal).
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('beactive-betriebe-konten', arbeit)
  }
  return arbeit()
}

/**
 * Ein Token-Paar, das der Server noch annimmt. Ist das Zugangs-Token
 * abgelaufen (das passiert nach etwa einer Stunde), wird es erneuert und
 * das neue Paar im Tresor abgelegt.
 */
export async function frischeTokens(z: Zugang, userId: string): Promise<TokenErgebnis> {
  return nacheinander(async () => {
    const t = tokensVon(userId)
    if (!t) return { art: 'weg' }
    // Eine Minute Luft, damit das Token nicht auf dem Weg zum Server abläuft.
    if (t.ablauf - 60 > Date.now() / 1000) return { art: 'ok', ...t }

    let antwort: Response
    try {
      antwort = await fetch(`${z.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: kopf(z),
        body: JSON.stringify({ refresh_token: t.erneuern }),
        signal: zeitlimit(),
      })
    } catch {
      return { art: 'spaeter' }
    }
    if (!antwort.ok) return (await istWeg(antwort)) ? { art: 'weg' } : { art: 'spaeter' }

    let daten: { access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number }
    try {
      daten = await antwort.json()
    } catch {
      return { art: 'spaeter' }
    }
    if (!daten.access_token || !daten.refresh_token) return { art: 'spaeter' }
    const neu: KontoTokens = {
      zugang: daten.access_token,
      erneuern: daten.refresh_token,
      ablauf: daten.expires_at ?? Math.floor(Date.now() / 1000) + (daten.expires_in ?? 3600),
    }
    if (!ersetzeTokens(userId, t.erneuern, neu)) {
      // Im Tresor liegt inzwischen etwas anderes (das Konto wurde gerade
      // aktiv oder entfernt). Dann gilt, was dort steht.
      const jetzt = tokensVon(userId)
      return jetzt ? { art: 'ok', ...jetzt } : { art: 'weg' }
    }
    return { art: 'ok', ...neu }
  })
}

/** Fragt den Server, ob es die Anmeldung zu diesem Token noch gibt. */
export async function pruefeAnmeldung(z: Zugang, zugangsToken: string): Promise<'ok' | 'weg' | 'spaeter'> {
  try {
    const antwort = await fetch(`${z.url}/auth/v1/user`, { headers: kopf(z, zugangsToken), signal: zeitlimit() })
    if (antwort.ok) return 'ok'
    return (await istWeg(antwort)) ? 'weg' : 'spaeter'
  } catch {
    return 'spaeter'
  }
}

/**
 * Beendet genau diese eine Anmeldung auf dem Server (nicht die in der App
 * oder in anderen Browsern). Klappt es nicht, ist das kein Beinbruch: Das
 * Token liegt dann nirgends mehr und läuft von selbst ab.
 */
export async function beendeAnmeldung(z: Zugang, zugangsToken: string): Promise<void> {
  try {
    await fetch(`${z.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: kopf(z, zugangsToken), signal: zeitlimit() })
  } catch {
    // siehe oben
  }
}

/** Ein Redaktionskonto, wie die Datenbank es einem Admin auflistet. */
export type Redaktionskonto = {
  id: string
  full_name: string | null
  curated_for: string | null
  avatar_url: string | null
  is_disabled: boolean
  unread_count: number
}

/** Alle Redaktionskonten; null, wenn die Abfrage nicht klappte. Nur mit dem Token eines Admins kommt etwas zurück. */
export async function ladeRedaktionskonten(z: Zugang, adminToken: string): Promise<Redaktionskonto[] | null> {
  try {
    const antwort = await fetch(`${z.url}/rest/v1/rpc/admin_curated_accounts`, {
      method: 'POST',
      headers: kopf(z, adminToken),
      body: '{}',
      signal: zeitlimit(),
    })
    if (!antwort.ok) return null
    const daten: unknown = await antwort.json()
    return Array.isArray(daten) ? (daten as Redaktionskonto[]) : null
  } catch {
    return null
  }
}

/** Ablauf eines Zugangs-Tokens (steht im Token selbst); 0, wenn er sich nicht lesen lässt. */
function ablaufVon(zugangsToken: string): number {
  try {
    const teil = zugangsToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const exp: unknown = (JSON.parse(atob(teil)) as { exp?: unknown }).exp
    return typeof exp === 'number' ? exp : 0
  } catch {
    return 0
  }
}

/**
 * Lässt sich vom Server eine Anmeldung für ein Redaktionskonto ausstellen
 * (Funktion `admin-curated-session`, wie in der App). Der Server prüft, dass
 * der Aufrufer Admin ist, und schreibt jeden Zugriff ins Protokoll.
 */
export async function oeffneRedaktionskonto(
  z: Zugang,
  adminToken: string,
  kontoId: string,
): Promise<{ userId: string; email: string; tokens: KontoTokens } | null> {
  try {
    const antwort = await fetch(`${z.url}/functions/v1/admin-curated-session`, {
      method: 'POST',
      headers: kopf(z, adminToken),
      body: JSON.stringify({ account_id: kontoId }),
      signal: zeitlimit(),
    })
    if (!antwort.ok) return null
    const d = (await antwort.json()) as { user_id?: string; email?: string; access_token?: string; refresh_token?: string }
    if (!d.user_id || !d.access_token || !d.refresh_token || d.user_id !== kontoId) return null
    return {
      userId: d.user_id,
      email: d.email ?? '',
      tokens: { zugang: d.access_token, erneuern: d.refresh_token, ablauf: ablaufVon(d.access_token) },
    }
  } catch {
    return null
  }
}

/** Zahl der ungelesenen Nachrichten eines Kontos; null, wenn es sich nicht abfragen ließ. */
export async function zaehleUngelesen(z: Zugang, zugangsToken: string): Promise<number | null> {
  try {
    const antwort = await fetch(`${z.url}/rest/v1/rpc/direct_unread_count`, {
      method: 'POST',
      headers: kopf(z, zugangsToken),
      body: '{}',
      signal: zeitlimit(),
    })
    if (!antwort.ok) return null
    const zahl: unknown = await antwort.json()
    return typeof zahl === 'number' ? zahl : null
  } catch {
    return null
  }
}
