// Der „Tresor“: alle Konten, die in diesem Browser angemeldet sind – jedes
// mit seiner eigenen Anmeldung. Das Gegenstück zu `AccountVault.swift` in
// der App.
//
// Supabase kennt immer nur eine Anmeldung auf einmal. Meldet man sich mit
// einem zweiten Konto an, wird die erste einfach ersetzt – auf dem Server
// läuft sie weiter, nur der Browser hat sie vergessen. Der Tresor merkt sie
// sich: Er hebt für jedes Konto das Token-Paar auf und gibt beim Wechsel das
// richtige zurück. So braucht der Wechsel kein Passwort.
//
// Die Tokens des aktiven Kontos ändern sich etwa jede Stunde. Der
// PortalProvider reicht jede Änderung hierher weiter, damit im Tresor immer
// das Paar liegt, das noch gilt. Ein veraltetes Token würde der Server mit
// dem Ende dieser Anmeldung beantworten.
//
// Gespeichert wird im localStorage – dort, wo Supabase auch die aktive
// Anmeldung ablegt. Die Liste gilt für alle Tabs dieses Browsers.

/** Ein gemerktes Konto, wie die Auswahl es zeigt. Enthält nichts Geheimes. */
export type GemerktesKonto = {
  userId: string
  email: string
  /** Name des Betriebs; leer, solange das Profil noch nicht ausgefüllt ist */
  name: string
  /** Speicher-Pfad des Logos, leer ohne Logo */
  logo: string
  /** Wann das Konto zuletzt aktiv war (Millisekunden seit 1970) */
  zuletzt: number
  /** Admin-Konto: Es darf Redaktionskonten öffnen. */
  admin: boolean
  /**
   * Bei einem Redaktionskonto, das ein Admin geöffnet hat: dessen userId,
   * sonst leer. Solche Anmeldungen gehören zum Admin – geht er, gehen sie mit.
   */
  vonAdmin: string
}

/** Das Token-Paar einer Anmeldung. Wer es hat, ist dieses Konto. */
export type KontoTokens = {
  /** Kurzlebiges Token, das bei jeder Anfrage mitgeht (access token) */
  zugang: string
  /** Langlebiges Token, mit dem man ein neues Zugangs-Token holt (refresh token) */
  erneuern: string
  /** Ablauf des Zugangs-Tokens in Sekunden seit 1970 */
  ablauf: number
}

type Eintrag = GemerktesKonto & KontoTokens

const SCHLUESSEL = 'beactive-betriebe-konten'
const EREIGNIS = 'beactive-konten'
/** Wie in der App: Darüber fliegt das am längsten nicht genutzte Konto raus. */
export const MAX_KONTEN = 8

function speicher(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    // Manche Browser sperren den Speicher (privater Modus, strenge Einstellungen).
    return null
  }
}

function istEintrag(x: unknown): x is Eintrag {
  if (!x || typeof x !== 'object') return false
  const e = x as Record<string, unknown>
  return typeof e.userId === 'string' && typeof e.zugang === 'string' && typeof e.erneuern === 'string'
}

function lies(): Eintrag[] {
  const text = speicher()?.getItem(SCHLUESSEL)
  if (!text) return []
  try {
    const daten: unknown = JSON.parse(text)
    if (!Array.isArray(daten)) return []
    // Jeder Eintrag einzeln geprüft: Ein kaputter soll nicht alle mitreißen.
    return daten.filter(istEintrag).map((e) => ({
      userId: e.userId,
      email: typeof e.email === 'string' ? e.email : '',
      name: typeof e.name === 'string' ? e.name : '',
      logo: typeof e.logo === 'string' ? e.logo : '',
      zuletzt: typeof e.zuletzt === 'number' ? e.zuletzt : 0,
      admin: e.admin === true,
      vonAdmin: typeof e.vonAdmin === 'string' ? e.vonAdmin : '',
      zugang: e.zugang,
      erneuern: e.erneuern,
      ablauf: typeof e.ablauf === 'number' ? e.ablauf : 0,
    }))
  } catch {
    return []
  }
}

function schreib(liste: Eintrag[]) {
  const s = speicher()
  if (!s) return
  try {
    if (liste.length === 0) s.removeItem(SCHLUESSEL)
    else s.setItem(SCHLUESSEL, JSON.stringify(liste))
  } catch {
    // Speicher voll oder gesperrt: Dann gibt es eben keinen Schnellwechsel.
    return
  }
  // Andere Tabs erfahren die Änderung über das „storage“-Ereignis des
  // Browsers, dieser Tab nicht – deshalb ein eigenes Ereignis.
  window.dispatchEvent(new Event(EREIGNIS))
}

// ── Lesen für die Oberfläche ─────────────────────────────────────────────
// React fragt die Liste über useSyncExternalStore ab. Dafür muss dieselbe
// Liste dasselbe Objekt sein, solange sich nichts geändert hat – sonst
// zeichnet React endlos neu. Deshalb wird das Ergebnis je Speicher-Text gemerkt.

let letzterText: string | null = null
let letzteListe: GemerktesKonto[] = []
const LEER: GemerktesKonto[] = []

/** Alle gemerkten Konten, das zuletzt genutzte zuerst. */
export function gemerkteKonten(): GemerktesKonto[] {
  const text = speicher()?.getItem(SCHLUESSEL) ?? ''
  if (text !== letzterText) {
    letzterText = text
    letzteListe = lies()
      .map(({ userId, email, name, logo, zuletzt, admin, vonAdmin }) => ({ userId, email, name, logo, zuletzt, admin, vonAdmin }))
      .sort((a, b) => b.zuletzt - a.zuletzt)
  }
  return letzteListe
}

/** Auf dem Server (beim Vorab-Rendern) gibt es keine gemerkten Konten. */
export function keineKonten(): GemerktesKonto[] {
  return LEER
}

/** Ruft `hoerer` bei jeder Änderung der Liste auf – auch aus anderen Tabs. Rückgabe: abmelden. */
export function beiKontenAenderung(hoerer: () => void): () => void {
  const beiSpeicher = (e: StorageEvent) => {
    if (e.key === null || e.key === SCHLUESSEL) hoerer()
  }
  window.addEventListener('storage', beiSpeicher)
  window.addEventListener(EREIGNIS, hoerer)
  return () => {
    window.removeEventListener('storage', beiSpeicher)
    window.removeEventListener(EREIGNIS, hoerer)
  }
}

/** So heißt ein Konto in der Auswahl: der Betrieb, sonst die E-Mail-Adresse. */
export function kontoName(k: Pick<GemerktesKonto, 'name' | 'email'>): string {
  return k.name.trim() || k.email || 'Konto'
}

// ── Schreiben ────────────────────────────────────────────────────────────

/** Das Token-Paar eines Kontos, oder null, wenn es nicht (mehr) gemerkt ist. */
export function tokensVon(userId: string): KontoTokens | null {
  const e = lies().find((x) => x.userId === userId)
  return e ? { zugang: e.zugang, erneuern: e.erneuern, ablauf: e.ablauf } : null
}

/**
 * Hebt die neuesten Tokens eines Kontos auf und legt das Konto an, wenn es
 * neu ist. Wird bei jeder Anmeldung und jeder Token-Erneuerung des aktiven
 * Kontos aufgerufen.
 */
export function merkeAnmeldung(
  konto: { userId: string; email: string },
  tokens: KontoTokens,
  jetzt: number = Date.now(),
) {
  const liste = lies()
  const alt = liste.find((x) => x.userId === konto.userId)
  // Nichts Neues (dieselben Tokens, und das Konto steht schon vorn): nicht
  // schreiben. Supabase meldet die Anmeldung auch, wenn man nur zum Tab
  // zurückkommt – das soll nicht jedes Mal alle Tabs aufwecken.
  if (
    alt &&
    alt.zugang === tokens.zugang &&
    alt.erneuern === tokens.erneuern &&
    (!konto.email || alt.email === konto.email) &&
    liste.every((x) => x.zuletzt <= alt.zuletzt)
  ) {
    return
  }
  const neu: Eintrag = {
    userId: konto.userId,
    email: konto.email || alt?.email || '',
    name: alt?.name ?? '',
    logo: alt?.logo ?? '',
    zuletzt: jetzt,
    admin: alt?.admin ?? false,
    vonAdmin: alt?.vonAdmin ?? '',
    ...tokens,
  }
  schreib(kuerze(neu, liste))
}

/**
 * Setzt `neu` an den Anfang und hält die Grenze ein. Über der Grenze fällt
 * weg, was am längsten nicht genutzt wurde – zuerst geöffnete
 * Redaktionskonten (die lassen sich jederzeit neu öffnen), nie das Konto,
 * das gerade gespeichert wird, und nie `schonen` (das aktive Konto).
 */
function kuerze(neu: Eintrag, liste: Eintrag[], schonen = ''): Eintrag[] {
  const rest = liste.filter((x) => x.userId !== neu.userId).sort((a, b) => b.zuletzt - a.zuletzt)
  // Von hinten gesucht: Dort steht, was am längsten nicht genutzt wurde.
  const aeltestes = (passt: (x: Eintrag) => boolean) => {
    for (let i = rest.length - 1; i >= 0; i--) if (passt(rest[i])) return i
    return -1
  }
  while (rest.length + 1 > MAX_KONTEN) {
    let weg = aeltestes((x) => x.vonAdmin !== '' && x.userId !== schonen)
    if (weg < 0) weg = aeltestes((x) => x.userId !== schonen)
    rest.splice(weg >= 0 ? weg : rest.length - 1, 1)
  }
  return [neu, ...rest]
}

/**
 * Ist der Tresor voll, muss für ein neu geöffnetes Redaktionskonto ein
 * anderes weichen. Gibt zurück, welches: das am längsten ungenutzte
 * geöffnete Redaktionskonto, nie das aktive. So kann der Aufrufer dessen
 * Anmeldung vorher auch auf dem Server beenden, statt sie nur zu vergessen.
 * null: Es ist noch Platz, oder es gibt kein solches Konto.
 */
export function weichtFuer(neuId: string, aktivId: string | null): string | null {
  const liste = lies()
  if (liste.length < MAX_KONTEN || liste.some((x) => x.userId === neuId)) return null
  const geoeffnete = liste.filter((x) => x.vonAdmin && x.userId !== aktivId).sort((a, b) => a.zuletzt - b.zuletzt)
  return geoeffnete[0]?.userId ?? null
}

/**
 * Legt ein Redaktionskonto ab, das der Admin `vonAdmin` gerade geöffnet
 * hat. Aktiv wird es erst durch den anschließenden Wechsel.
 */
export function merkeAusgeliehen(
  konto: { userId: string; email: string; name: string; logo: string },
  tokens: KontoTokens,
  vonAdmin: string,
  /** Das gerade aktive Konto – es darf dabei nicht aus dem Tresor fallen. */
  aktivId: string,
  jetzt: number = Date.now(),
) {
  schreib(kuerze({ ...konto, zuletzt: jetzt, admin: false, vonAdmin, ...tokens }, lies(), aktivId))
}

/**
 * Tauscht bei einem Konto, das gerade nicht aktiv ist, ein erneuertes
 * Token-Paar ein – aber nur, wenn im Tresor noch das Token liegt, von dem
 * die Erneuerung ausging. Hat inzwischen jemand anderes (ein zweiter Tab)
 * ein neueres Paar abgelegt, bleibt das stehen. `zuletzt` ändert sich
 * nicht: Nachsehen, wie viel ungelesen ist, heißt nicht, das Konto zu nutzen.
 */
export function ersetzeTokens(userId: string, altesErneuern: string, neu: KontoTokens): boolean {
  const liste = lies()
  const e = liste.find((x) => x.userId === userId)
  if (!e || e.erneuern !== altesErneuern) return false
  schreib(liste.map((x) => (x.userId === userId ? { ...x, ...neu } : x)))
  return true
}

/** Name, Logo und Admin-Kennzeichen für die Auswahl. Ohne gemerkte Anmeldung passiert nichts. */
export function merkeProfil(userId: string, name: string, logo: string, admin: boolean) {
  const liste = lies()
  const e = liste.find((x) => x.userId === userId)
  if (!e || (e.name === name && e.logo === logo && e.admin === admin)) return
  schreib(liste.map((x) => (x.userId === userId ? { ...x, name, logo, admin } : x)))
}

/** Nimmt ein Konto aus dem Tresor. Die Anmeldung auf dem Server beendet das nicht. */
export function vergissKonto(userId: string) {
  const liste = lies()
  if (liste.some((x) => x.userId === userId)) schreib(liste.filter((x) => x.userId !== userId))
}
