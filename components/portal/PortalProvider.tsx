'use client'

// Der Unternehmensbereich spricht direkt aus dem Browser mit Supabase – mit
// demselben öffentlichen Schlüssel wie die App. Was ein angemeldetes
// Unternehmen lesen und ändern darf, entscheidet die Datenbank (Row Level
// Security), nicht diese Website. Zugangsdaten laufen deshalb nie über
// unseren Webserver.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { createClient, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { Nachricht, Profil } from '@/lib/portal/typen'
import { PROFIL_SPALTEN } from '@/lib/portal/typen'
import {
  beiKontenAenderung,
  gemerkteKonten,
  keineKonten,
  kontoName,
  merkeAnmeldung,
  merkeAusgeliehen,
  merkeProfil,
  tokensVon,
  vergissKonto as vergissImTresor,
  weichtFuer,
  type GemerktesKonto,
} from '@/lib/portal/tresor'
import {
  beendeAnmeldung,
  frischeTokens,
  ladeRedaktionskonten as holeRedaktionskonten,
  oeffneRedaktionskonto as holeRedaktionsSitzung,
  pruefeAnmeldung,
  zaehleUngelesen,
  type Redaktionskonto,
} from '@/lib/portal/konten'
import styles from './Portal.module.css'

type Zustand =
  /** Sitzung wird noch aus dem Browser-Speicher gelesen */
  | 'laedt'
  | 'abgemeldet'
  | 'angemeldet'

/**
 * Eine Änderung in der Tabelle der Nachrichten, wie sie live vom Server
 * kommt: neue Nachricht, geänderte (z. B. „gelesen“) oder gelöschte.
 */
export type NachrichtenEreignis =
  | { art: 'neu' | 'geaendert'; nachricht: Nachricht }
  | { art: 'geloescht'; id: string }

type PortalWert = {
  /** false, wenn die Zugangsdaten zur Datenbank auf dem Server fehlen */
  konfiguriert: boolean
  /** null auf dem Server und solange nichts konfiguriert ist */
  supabase: SupabaseClient | null
  zustand: Zustand
  session: Session | null
  profil: Profil | null
  /** true, solange das Profil nach der Anmeldung noch geladen wird */
  profilLaedt: boolean
  /** null nach dem Laden heißt: Es gibt noch keine Profil-Zeile */
  profilFehler: string
  /** Fehlertext aus einem abgelaufenen Link in einer E-Mail, sonst leer */
  linkFehler: string
  /** Blendet die Meldung zum abgelaufenen Link aus (nach einem neuen Versuch) */
  vergissLinkFehler: () => void
  ladeProfil: () => Promise<void>
  setProfil: (p: Profil) => void
  /**
   * Meldet nur das aktive Konto in diesem Browser ab. Sind weitere Konten
   * gemerkt, geht es im zuletzt genutzten weiter (wie in der App).
   */
  abmelden: () => Promise<void>
  /** Meldet alle gemerkten Konten in diesem Browser ab. */
  alleAbmelden: () => Promise<void>
  /** true, solange „Abmelden“ oder „Alle abmelden“ läuft */
  meldetAb: boolean
  /**
   * Meldet ein weiteres Konto an; das bisherige bleibt gemerkt. Ist das
   * Konto schon in diesem Browser angemeldet, wird nur hineingewechselt.
   * `text`: Fehler beim Wechsel; `error`: Fehler der Anmeldung.
   */
  weiteresKontoAnmelden: (email: string, passwort: string) => Promise<{ error: AuthError | null; text: string }>
  /** Alle Konten, die in diesem Browser angemeldet sind – das aktive eingeschlossen. */
  konten: GemerktesKonto[]
  /** Wechselt ohne Passwort in ein gemerktes Konto. Rückgabe: Fehlertext, leer bei Erfolg. */
  wechsleKonto: (userId: string) => Promise<string>
  /** true, solange ein Wechsel läuft */
  wechselt: boolean
  /** Nimmt ein gemerktes, nicht aktives Konto aus diesem Browser. */
  entferneKonto: (userId: string) => Promise<void>
  /** Ungelesene Nachrichten der anderen gemerkten Konten, je Konto */
  andereUngelesen: Record<string, number>
  ladeAndereUngelesen: (erzwingen?: boolean) => Promise<void>
  /**
   * Alle Redaktionskonten – nur, solange ein Admin-Konto in diesem Browser
   * angemeldet ist (aktiv oder gemerkt). null: ließ sich nicht laden.
   */
  ladeRedaktionskonten: () => Promise<Redaktionskonto[] | null>
  /** Öffnet ein Redaktionskonto im Namen des Admins und wechselt hinein. Rückgabe: Fehlertext, leer bei Erfolg. */
  oeffneRedaktionskonto: (konto: Redaktionskonto) => Promise<string>
  /** Kurze Bestätigung nach einem Wechsel („Du bist jetzt als … angemeldet“), sonst leer */
  kontoHinweis: string
  /** Zahl der ungelesenen Nachrichten von Gästen (für den Reiter) */
  ungelesen: number
  ladeUngelesen: () => Promise<void>
  /** Meldet eine Funktion an, die bei jeder Nachrichten-Änderung läuft. Rückgabe: abmelden. */
  beiNachricht: (hoerer: (e: NachrichtenEreignis) => void) => () => void
}

const PortalContext = createContext<PortalWert | null>(null)

export function usePortal(): PortalWert {
  const wert = useContext(PortalContext)
  if (!wert) throw new Error('usePortal braucht den PortalProvider (app/betriebe/layout.tsx)')
  return wert
}

// Ein Client pro Browser-Tab, nicht pro Rendern: Zwei Clients mit demselben
// Speicher würden sich beim Erneuern der Sitzung gegenseitig stören.
let client: SupabaseClient | null = null
/** Unter diesem Namen legt Supabase die aktive Anmeldung im localStorage ab. */
const SPEICHER = 'beactive-betriebe'
let linkFehlerBeimStart = ''

function holeClient(url: string, anonKey: string): SupabaseClient | null {
  // Auf dem Server (beim Vorab-Rendern) gibt es keinen Browser-Speicher und
  // niemanden, der angemeldet sein könnte.
  if (typeof window === 'undefined' || !url || !anonKey) return null
  if (!client) {
    // Links aus E-Mails bringen ihr Ergebnis hinter dem # mit. Supabase
    // räumt das gleich weg – einen Fehler (Link abgelaufen) merken wir uns.
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    if (hash.get('error')) {
      linkFehlerBeimStart =
        hash.get('error_code') === 'otp_expired'
          ? 'Der Link aus der E-Mail ist abgelaufen oder wurde schon benutzt. Bitte fordere einen neuen an.'
          : 'Der Link aus der E-Mail hat nicht funktioniert. Bitte fordere einen neuen an.'
    }
    client = createClient(url, anonKey, {
      auth: {
        // Eigener Name im localStorage, damit nichts anderes auf der Seite
        // dazwischenfunkt.
        storageKey: SPEICHER,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // Links aus E-Mails sollen auch gehen, wenn man sie auf einem
        // anderen Gerät öffnet als dem, auf dem man sie angefordert hat.
        flowType: 'implicit',
      },
    })
  }
  return client
}

const WECHSEL_FEHLER = 'Der Wechsel hat nicht geklappt. Bitte versuch es noch einmal.'
const KEINE_VERBINDUNG = 'Keine Verbindung. Bitte prüf dein Internet und versuch es noch einmal.'

function abgelaufenText(name: string): string {
  return name
    ? `Die Anmeldung bei „${name}“ ist abgelaufen. Füg das Konto bitte neu hinzu.`
    : 'Die Anmeldung ist abgelaufen. Füg das Konto bitte neu hinzu.'
}

export default function PortalProvider({
  url,
  anonKey,
  children,
}: {
  url: string
  anonKey: string
  children: React.ReactNode
}) {
  const konfiguriert = Boolean(url && anonKey)
  const supabase = holeClient(url, anonKey)

  const [zustand, setZustand] = useState<Zustand>(konfiguriert ? 'laedt' : 'abgemeldet')
  const [session, setSession] = useState<Session | null>(null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [profilGeladen, setProfilGeladen] = useState(false)
  const [profilFehler, setProfilFehler] = useState('')
  const [ungelesen, setUngelesen] = useState(0)
  const [linkFehlerWeg, setLinkFehlerWeg] = useState(false)
  const [wechselt, setWechselt] = useState(false)
  const [andereUngelesen, setAndereUngelesen] = useState<Record<string, number>>({})
  const [kontoHinweis, setKontoHinweis] = useState('')
  const [meldetAb, setMeldetAb] = useState(false)
  // Ein anderer Tab hat das Konto gewechselt, dieser zeigt noch das alte.
  const [fremd, setFremd] = useState<{ id: string; email: string } | null>(null)
  const [fremdFehler, setFremdFehler] = useState('')
  const router = useRouter()
  // Die gemerkten Konten liegen im localStorage (lib/portal/tresor.ts).
  // useSyncExternalStore hält die Anzeige damit im Takt – auch wenn ein
  // anderer Tab die Liste ändert.
  const konten = useSyncExternalStore(beiKontenAenderung, gemerkteKonten, keineKonten)
  const zugang = useMemo(() => ({ url, anonKey }), [url, anonKey])
  // Welches Konto bei Supabase gerade aktiv ist – als ref, damit auch
  // Antworten, die noch unterwegs waren, nach einem Wechsel nachsehen
  // können, ob sie überhaupt noch zum sichtbaren Konto gehören.
  const aktiv = useRef<string | null>(null)
  // Welches Konto dieser Tab zeigt. Meist dasselbe wie `aktiv` – nur nicht,
  // solange ein Wechsel aus einem anderen Tab auf Bestätigung wartet.
  const gezeigt = useRef<string | null>(null)
  // Die Anmeldung, zu der ein anderer Tab gewechselt hat (noch nicht übernommen)
  const wartend = useRef<Session | null>(null)
  // true, während dieser Tab selbst ein Konto anmeldet oder wechselt
  const hierAusgeloest = useRef(false)
  const abmeldenLaeuft = useRef(false)
  const wechselLaeuft = useRef(false)
  const letzteZaehlung = useRef(0)
  const hinweisUhr = useRef(0)
  // Wer gerade auf Nachrichten wartet (die Nachrichten-Seite). Ein ref, weil
  // sich die Liste ändern darf, ohne dass die Seite neu gezeichnet wird.
  const hoerer = useRef(new Set<(e: NachrichtenEreignis) => void>())

  const userId = session?.user.id ?? null

  // Zeigt eine Anmeldung (oder keine) in diesem Tab an.
  const zeige = useCallback((neu: Session | null) => {
    const id = neu?.user.id ?? null
    if (id !== gezeigt.current) {
      // Ein anderes Konto (oder keins mehr): Nichts vom vorherigen darf
      // stehen bleiben. Bis das neue Profil da ist, zeigen die Seiten „Lädt“.
      gezeigt.current = id
      setProfil(null)
      setProfilGeladen(false)
      setProfilFehler('')
      setUngelesen(0)
      setAndereUngelesen({})
      letzteZaehlung.current = 0
    }
    wartend.current = null
    setFremd(null)
    setFremdFehler('')
    setSession(neu)
    setZustand(neu ? 'angemeldet' : 'abgemeldet')
  }, [])

  // Sitzung beobachten: Anmelden, Abmelden, automatisches Erneuern. Der erste
  // Aufruf kommt sofort mit dem, was im Browser gespeichert ist. Supabase
  // meldet hier auch, was in anderen Tabs passiert.
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((ereignis, neu) => {
      const vorher = aktiv.current
      const jetzt = neu?.user.id ?? null
      aktiv.current = jetzt
      if (neu) {
        // Jede Anmeldung und jede Token-Erneuerung wandert in den Tresor.
        merkeAnmeldung(
          { userId: neu.user.id, email: neu.user.email ?? '' },
          {
            zugang: neu.access_token,
            erneuern: neu.refresh_token,
            ablauf: neu.expires_at ?? Math.floor(Date.now() / 1000) + neu.expires_in,
          },
        )
      } else if (ereignis === 'SIGNED_OUT' && vorher) {
        // Abgemeldet (von Hand oder weil die Anmeldung abgelaufen ist): Die
        // gemerkten Tokens dieses Kontos gelten nicht mehr.
        vergissImTresor(vorher)
      }
      if (jetzt && gezeigt.current && jetzt !== gezeigt.current && !hierAusgeloest.current) {
        // Ein anderer Tab hat in ein anderes Konto gewechselt. Hier könnte
        // gerade ein halb ausgefülltes Formular stehen – das soll weder
        // stillschweigend verschwinden noch im falschen Konto gespeichert
        // werden. Also: Seite sperren und fragen (siehe unten).
        wartend.current = neu
        setFremd({ id: jetzt, email: neu?.user.email ?? '' })
        return
      }
      zeige(neu)
    })
    return () => data.subscription.unsubscribe()
  }, [supabase, zeige])

  // Hat ein anderer Tab die Anmeldung ohne Server gelöscht (siehe
  // `meldeHierAb`), kommt hier kein Supabase-Ereignis an – nur das
  // „storage“-Ereignis des Browsers.
  useEffect(() => {
    if (!supabase) return
    let uhr = 0
    const beiSpeicher = (e: StorageEvent) => {
      if (e.key !== null && (e.key !== SPEICHER || e.newValue !== null)) return
      window.clearTimeout(uhr)
      // Kurz warten: Meist meldet Supabase das Abmelden gleich selbst.
      uhr = window.setTimeout(async () => {
        if (!aktiv.current && !gezeigt.current) return
        const { data } = await supabase.auth.getSession()
        if (data.session) return
        aktiv.current = null
        zeige(null)
      }, 300)
    }
    window.addEventListener('storage', beiSpeicher)
    return () => {
      window.removeEventListener('storage', beiSpeicher)
      window.clearTimeout(uhr)
    }
  }, [supabase, zeige])

  const ladeProfil = useCallback(async () => {
    if (!supabase || !userId) return
    setProfilFehler('')
    // Bis die Antwort da ist, gilt das Profil als „lädt“. Sonst sähe ein
    // zweiter Versuch nach einem Fehler kurz so aus, als gäbe es kein Profil.
    setProfilGeladen(false)
    const { data, error } = await supabase
      .from('profiles')
      .select(PROFIL_SPALTEN)
      .eq('id', userId)
      .maybeSingle()
    // Inzwischen in ein anderes Konto gewechselt: Diese Antwort gehört zum alten.
    if (aktiv.current !== userId) return
    if (error) {
      setProfilFehler('Dein Profil ließ sich gerade nicht laden.')
    } else {
      setProfil((data as Profil | null) ?? null)
    }
    setProfilGeladen(true)
  }, [supabase, userId])

  // Name und Logo des aktiven Kontos für die Konten-Auswahl festhalten.
  useEffect(() => {
    if (profil && profil.id === userId) {
      merkeProfil(profil.id, profil.full_name ?? '', profil.avatar_url ?? '', profil.is_admin === true)
    }
  }, [profil, userId])

  // Profil laden, sobald jemand angemeldet ist. Der Aufruf läuft in einem
  // eigenen Takt, damit er nicht mitten in Supabases Sitzungs-Rückruf startet.
  useEffect(() => {
    if (!userId) return
    const t = window.setTimeout(() => void ladeProfil(), 0)
    return () => window.clearTimeout(t)
  }, [userId, ladeProfil])

  const ladeUngelesen = useCallback(async () => {
    if (!supabase || !userId) return
    const { data } = await supabase.rpc('direct_unread_count')
    if (typeof data === 'number' && aktiv.current === userId) setUngelesen(data)
  }, [supabase, userId])

  const beiNachricht = useCallback((h: (e: NachrichtenEreignis) => void) => {
    hoerer.current.add(h)
    return () => {
      hoerer.current.delete(h)
    }
  }, [])

  // Live-Kanal: Supabase schickt jede Änderung an `direct_messages`, die
  // dieses Konto lesen darf, sofort in den Browser („Realtime“). Ein Kanal
  // für alle Seiten – er versorgt den Zähler am Reiter und die offene
  // Unterhaltung. Fällt die Verbindung aus, holt der Minutentakt den Zähler nach.
  useEffect(() => {
    if (!supabase || !userId) return
    const kanal = supabase
      .channel(`betriebe-nachrichten-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'direct_messages' }, (aenderung) => {
        // Wartet ein Wechsel aus einem anderen Tab, kommen hier schon die
        // Nachrichten des neuen Kontos an – nicht in die alte Ansicht damit.
        if (aktiv.current !== userId) return
        let ereignis: NachrichtenEreignis | null = null
        if (aenderung.eventType === 'DELETE') {
          const id = (aenderung.old as { id?: string }).id
          if (id) ereignis = { art: 'geloescht', id }
        } else {
          ereignis = { art: aenderung.eventType === 'INSERT' ? 'neu' : 'geaendert', nachricht: aenderung.new as Nachricht }
        }
        if (ereignis) for (const h of hoerer.current) h(ereignis)
        if (aenderung.eventType === 'DELETE') {
          // Lösch-Ereignisse verschickt Supabase ohne Rechteprüfung, nur mit
          // der Nummer der Zeile – also auch für fremde Unterhaltungen. Ob
          // eine eigene betroffen war, weiß erst die nächste Zählung; die
          // läuft deshalb höchstens einmal alle fünf Sekunden.
          if (!langsam) {
            langsam = window.setTimeout(() => {
              langsam = 0
              void ladeUngelesen()
            }, 5000)
          }
          return
        }
        // Gebündelt nachzählen: „Gelesen“ ändert oft viele Zeilen auf einmal.
        window.clearTimeout(start)
        start = window.setTimeout(() => void ladeUngelesen(), 250)
      })
      .subscribe()
    const nachsehen = () => {
      if (document.visibilityState === 'visible') void ladeUngelesen()
    }
    let start = window.setTimeout(nachsehen, 0)
    let langsam = 0
    const takt = window.setInterval(nachsehen, 60_000)
    document.addEventListener('visibilitychange', nachsehen)
    return () => {
      window.clearTimeout(start)
      window.clearTimeout(langsam)
      window.clearInterval(takt)
      document.removeEventListener('visibilitychange', nachsehen)
      void supabase.removeChannel(kanal)
    }
  }, [supabase, userId, ladeUngelesen])

  const vergissLinkFehler = useCallback(() => setLinkFehlerWeg(true), [])

  const zeigeKontoHinweis = useCallback((text: string) => {
    window.clearTimeout(hinweisUhr.current)
    setKontoHinweis(text)
    hinweisUhr.current = window.setTimeout(() => setKontoHinweis(''), 6000)
  }, [])

  // Wechsel in ein gemerktes Konto. Niemand wird abgemeldet: Das Konto, das
  // man verlässt, bleibt in der Liste und ist auf demselben Weg wieder da.
  const wechsleStill = useCallback(
    async (ziel: string): Promise<string> => {
      if (!supabase) return WECHSEL_FEHLER
      if (ziel === aktiv.current) return ''
      if (wechselLaeuft.current) return WECHSEL_FEHLER
      wechselLaeuft.current = true
      setWechselt(true)
      try {
        const k = gemerkteKonten().find((x) => x.userId === ziel)
        const name = k ? kontoName(k) : ''
        // Erst prüfen, dann umschalten. Würde der Supabase-Client selbst
        // feststellen, dass die Ziel-Anmeldung nicht mehr gilt, würfe er
        // dabei auch das aktive Konto hinaus.
        const frisch = await frischeTokens(zugang, ziel)
        if (frisch.art === 'spaeter') return KEINE_VERBINDUNG
        const stand = frisch.art === 'ok' ? await pruefeAnmeldung(zugang, frisch.zugang) : 'weg'
        if (stand === 'spaeter') return KEINE_VERBINDUNG
        if (frisch.art !== 'ok' || stand === 'weg') {
          // Die gemerkte Anmeldung gibt es auf dem Server nicht mehr. Den
          // Eintrag zu behalten hieße, einen Wechsel anzubieten, der nie klappt.
          vergissImTresor(ziel)
          return abgelaufenText(name)
        }
        // Supabase meldet den Wechsel noch während setSession. Die Markierung
        // sagt dem Beobachter oben: Das kam aus diesem Tab, sofort anzeigen.
        hierAusgeloest.current = true
        let antwort: Awaited<ReturnType<typeof supabase.auth.setSession>>
        try {
          antwort = await supabase.auth.setSession({
            access_token: frisch.zugang,
            refresh_token: frisch.erneuern,
          })
        } finally {
          hierAusgeloest.current = false
        }
        const { data, error } = antwort
        if (error || data.session?.user.id !== ziel) return WECHSEL_FEHLER
        return ''
      } catch {
        return WECHSEL_FEHLER
      } finally {
        wechselLaeuft.current = false
        setWechselt(false)
      }
    },
    [supabase, zugang],
  )

  const wechsleKonto = useCallback(
    async (ziel: string): Promise<string> => {
      // Während des Abmeldens wechselt nur `abmelden` selbst.
      if (abmeldenLaeuft.current) return WECHSEL_FEHLER
      const k = gemerkteKonten().find((x) => x.userId === ziel)
      const fehler = await wechsleStill(ziel)
      if (!fehler && k) zeigeKontoHinweis(`Du bist jetzt als „${kontoName(k)}“ angemeldet.`)
      return fehler
    },
    [wechsleStill, zeigeKontoHinweis],
  )

  // Nimmt eine gemerkte, nicht aktive Anmeldung aus dem Browser und beendet sie auf dem Server.
  const entferneStill = useCallback(
    async (ziel: string) => {
      if (ziel === aktiv.current) return
      const frisch = await frischeTokens(zugang, ziel)
      vergissImTresor(ziel)
      setAndereUngelesen((alle) => Object.fromEntries(Object.entries(alle).filter(([id]) => id !== ziel)))
      if (frisch.art === 'ok') await beendeAnmeldung(zugang, frisch.zugang)
    },
    [zugang],
  )

  // Die Redaktionskonten, die ein Admin geöffnet hat, gehören zu ihm: Ohne
  // ihn sollen sie nicht im Browser liegen bleiben (wie in der App).
  const raeumeAusgeliehene = useCallback(
    async (adminId: string) => {
      for (const k of gemerkteKonten()) {
        if (k.vonAdmin === adminId) await entferneStill(k.userId)
      }
    },
    [entferneStill],
  )

  // Ein gemerktes Konto entfernen, ohne erst hineinzuwechseln.
  const entferneKonto = useCallback(
    async (ziel: string) => {
      if (ziel === aktiv.current) return
      await raeumeAusgeliehene(ziel)
      await entferneStill(ziel)
    },
    [entferneStill, raeumeAusgeliehene],
  )

  // Meldet das aktive Konto in diesem Browser ab. scope 'local': nur dieser
  // Browser, die App auf dem Handy bleibt angemeldet.
  const meldeHierAb = useCallback(async () => {
    if (!supabase) return
    const ich = aktiv.current
    let fehlgeschlagen: boolean
    try {
      fehlgeschlagen = Boolean((await supabase.auth.signOut({ scope: 'local' })).error)
    } catch {
      fehlgeschlagen = true
    }
    if (!fehlgeschlagen) return
    // Server nicht erreichbar: Dann behält supabase-js die Anmeldung einfach
    // – wer abmelden will, wäre noch drin. Also selbst löschen. Auf dem
    // Server bleibt die Anmeldung zwar bestehen, aber kein Browser hat
    // mehr das Token dazu.
    try {
      window.localStorage.removeItem(SPEICHER)
    } catch {
      // Speicher gesperrt: Dann lag dort auch nichts.
    }
    if (ich) vergissImTresor(ich)
    aktiv.current = null
    zeige(null)
  }, [supabase, zeige])

  const abmelden = useCallback(async () => {
    // Ein zweiter Klick, während das erste Abmelden (oder ein Wechsel) noch
    // läuft, würde sonst das Konto abmelden, in das gerade gewechselt wird.
    if (!supabase || abmeldenLaeuft.current || wechselLaeuft.current) return
    abmeldenLaeuft.current = true
    setMeldetAb(true)
    try {
      const ich = aktiv.current
      const { data } = await supabase.auth.getSession()
      const altesToken = data.session?.access_token
      // Geht der Admin, gehen die Redaktionskonten mit, die er geöffnet hat.
      if (ich) await raeumeAusgeliehene(ich)
      // Weiter im zuletzt genutzten anderen Konto, wenn es eins gibt.
      for (const k of gemerkteKonten()) {
        if (k.userId === ich) continue
        const fehler = await wechsleStill(k.userId)
        if (!fehler) {
          // Erst nach dem Wechsel aufräumen: So gibt es keinen Moment ohne
          // Anmeldung, in dem die Seite zur Anmelde-Maske springen würde.
          if (ich) vergissImTresor(ich)
          if (altesToken) void beendeAnmeldung(zugang, altesToken)
          zeigeKontoHinweis(`Abgemeldet. Du bist jetzt als „${kontoName(k)}“ angemeldet.`)
          return
        }
        // Ein abgelaufener Eintrag ist jetzt entfernt – dann das nächste Konto
        // versuchen. Fehlt nur die Verbindung, scheitern die anderen auch.
        if (tokensVon(k.userId)) break
      }
      await meldeHierAb()
    } finally {
      abmeldenLaeuft.current = false
      setMeldetAb(false)
    }
  }, [supabase, zugang, wechsleStill, zeigeKontoHinweis, meldeHierAb, raeumeAusgeliehene])

  const alleAbmelden = useCallback(async () => {
    if (!supabase || abmeldenLaeuft.current || wechselLaeuft.current) return
    abmeldenLaeuft.current = true
    setMeldetAb(true)
    try {
      const ich = aktiv.current
      for (const k of gemerkteKonten()) {
        if (k.userId !== ich) await entferneKonto(k.userId)
      }
      await meldeHierAb()
    } finally {
      abmeldenLaeuft.current = false
      setMeldetAb(false)
    }
  }, [supabase, entferneKonto, meldeHierAb])

  const weiteresKontoAnmelden = useCallback(
    async (email: string, passwort: string): Promise<{ error: AuthError | null; text: string }> => {
      if (!supabase) return { error: null, text: WECHSEL_FEHLER }
      const adresse = email.trim().toLowerCase()
      const gemerkt = gemerkteKonten().find((k) => k.userId !== aktiv.current && k.email.toLowerCase() === adresse)
      if (gemerkt) {
        // Schon in diesem Browser angemeldet: einfach hineinwechseln. Eine
        // zweite Anmeldung ließe die erste ungenutzt auf dem Server liegen.
        const text = await wechsleKonto(gemerkt.userId)
        // War die gemerkte Anmeldung abgelaufen, ist der Eintrag jetzt weg –
        // dann unten ganz normal mit dem Passwort anmelden.
        if (!text || tokensVon(gemerkt.userId)) return { error: null, text }
      }
      hierAusgeloest.current = true
      try {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: passwort })
        return { error, text: '' }
      } finally {
        hierAusgeloest.current = false
      }
    },
    [supabase, wechsleKonto],
  )

  // Wie viel ist in den anderen Konten ungelesen? Ohne `erzwingen` höchstens
  // einmal pro Minute – die Antwort ändert sich selten schneller.
  const ladeAndereUngelesen = useCallback(
    async (erzwingen = false) => {
      const jetzt = Date.now()
      if (!erzwingen && jetzt - letzteZaehlung.current < 50_000) return
      // Wartet ein Wechsel aus einem anderen Tab, passt nichts zusammen.
      if (aktiv.current !== gezeigt.current) return
      letzteZaehlung.current = jetzt
      const ich = aktiv.current
      const zahlen: Record<string, number> = {}
      for (const k of gemerkteKonten()) {
        // Geöffnete Redaktionskonten zählt schon deren eigene Liste.
        if (k.userId === ich || k.vonAdmin) continue
        const frisch = await frischeTokens(zugang, k.userId)
        if (frisch.art !== 'ok') continue
        const zahl = await zaehleUngelesen(zugang, frisch.zugang)
        if (zahl !== null) zahlen[k.userId] = zahl
      }
      // Während der Abfrage gewechselt: Die Zahlen passen nicht mehr.
      if (aktiv.current === ich) setAndereUngelesen(zahlen)
    },
    [zugang],
  )

  // Die Zahlen der anderen Konten: gleich nach jedem Wechsel (das Konto, das
  // man verlassen hat, gehört jetzt dazu) und danach jede Minute.
  const andereAnzahl = konten.filter((k) => k.userId !== userId && !k.vonAdmin).length
  useEffect(() => {
    if (!userId || andereAnzahl === 0) return
    const t = window.setTimeout(() => void ladeAndereUngelesen(true), 0)
    const takt = window.setInterval(() => {
      if (document.visibilityState === 'visible') void ladeAndereUngelesen()
    }, 60_000)
    return () => {
      window.clearTimeout(t)
      window.clearInterval(takt)
    }
  }, [userId, andereAnzahl, ladeAndereUngelesen])

  // Redaktionskonten: Der Admin darf sie öffnen, ohne ihr Passwort zu
  // kennen. Dafür braucht es das Token des Admin-Kontos – das aktive oder,
  // wenn gerade ein Redaktionskonto aktiv ist, das gemerkte.
  const adminToken = useCallback(async (): Promise<{ id: string; token: string } | null> => {
    const admin = gemerkteKonten().find((k) => k.admin)
    if (!admin || !supabase) return null
    if (admin.userId === aktiv.current) {
      const { data } = await supabase.auth.getSession()
      return data.session ? { id: admin.userId, token: data.session.access_token } : null
    }
    const frisch = await frischeTokens(zugang, admin.userId)
    return frisch.art === 'ok' ? { id: admin.userId, token: frisch.zugang } : null
  }, [supabase, zugang])

  const ladeRedaktionskonten = useCallback(async () => {
    const admin = await adminToken()
    return admin ? holeRedaktionskonten(zugang, admin.token) : null
  }, [adminToken, zugang])

  const oeffneRedaktionskonto = useCallback(
    async (konto: Redaktionskonto): Promise<string> => {
      if (konto.id === aktiv.current) return ''
      // Schon geöffnet: einfach hineinwechseln. Ist die Anmeldung inzwischen
      // abgelaufen, hat der Wechsel den Eintrag entfernt – dann neu öffnen.
      if (tokensVon(konto.id)) {
        const text = await wechsleKonto(konto.id)
        if (!text || tokensVon(konto.id)) return text
      }
      const admin = await adminToken()
      if (!admin) return 'Dafür muss das Admin-Konto in diesem Browser angemeldet sein.'
      const sitzung = await holeRedaktionsSitzung(zugang, admin.token, konto.id)
      if (!sitzung) return 'Das Redaktionskonto ließ sich nicht öffnen. Bitte versuch es noch einmal.'
      // Ist der Tresor voll, weicht das am längsten ungenutzte geöffnete
      // Redaktionskonto – und zwar richtig: Seine Anmeldung wird auch auf
      // dem Server beendet, nicht nur hier vergessen.
      const weicht = weichtFuer(sitzung.userId, aktiv.current)
      if (weicht) await entferneStill(weicht)
      merkeAusgeliehen(
        { userId: sitzung.userId, email: sitzung.email, name: konto.full_name ?? '', logo: konto.avatar_url ?? '' },
        sitzung.tokens,
        admin.id,
        aktiv.current ?? '',
      )
      return wechsleKonto(konto.id)
    },
    [adminToken, wechsleKonto, zugang, entferneStill],
  )

  // Liegt ein geöffnetes Redaktionskonto noch im Browser, sein Admin aber
  // nicht mehr (Anmeldung abgelaufen, in einem anderen Tab entfernt), wird
  // es aufgeräumt. Das gerade aktive bleibt, bis man es verlässt.
  useEffect(() => {
    const verwaist = konten.filter(
      (k) => k.vonAdmin && k.userId !== userId && !konten.some((a) => a.userId === k.vonAdmin),
    )
    if (verwaist.length === 0) return
    const t = window.setTimeout(() => {
      for (const k of verwaist) void entferneStill(k.userId)
    }, 0)
    return () => window.clearTimeout(t)
  }, [konten, userId, entferneStill])

  // Wechsel aus einem anderen Tab: übernehmen oder zurückwechseln.
  const fremdName = fremd
    ? (() => {
        const k = konten.find((x) => x.userId === fremd.id)
        return k ? kontoName(k) : fremd.email || 'ein anderes Konto'
      })()
    : ''
  const gezeigtesKonto = konten.find((k) => k.userId === session?.user.id)
  const gezeigterName = gezeigtesKonto ? kontoName(gezeigtesKonto) : session?.user.email ?? 'dem bisherigen Konto'
  const folgeFremdemWechsel = () => {
    const neu = wartend.current
    if (!neu) return
    zeige(neu)
    // Die offene Seite gehört zum alten Konto.
    router.push('/betriebe')
  }
  const zurueckWechseln = async () => {
    if (!session) return
    setFremdFehler('')
    const text = await wechsleKonto(session.user.id)
    if (text) setFremdFehler(text)
  }

  const wert = useMemo<PortalWert>(
    () => ({
      konfiguriert,
      supabase,
      zustand,
      session,
      profil,
      profilLaedt: zustand === 'angemeldet' && !profilGeladen,
      profilFehler,
      linkFehler: zustand === 'laedt' || linkFehlerWeg ? '' : linkFehlerBeimStart,
      vergissLinkFehler,
      ladeProfil,
      setProfil,
      abmelden,
      alleAbmelden,
      meldetAb,
      weiteresKontoAnmelden,
      konten,
      wechsleKonto,
      wechselt,
      entferneKonto,
      andereUngelesen,
      ladeAndereUngelesen,
      ladeRedaktionskonten,
      oeffneRedaktionskonto,
      kontoHinweis,
      ungelesen,
      ladeUngelesen,
      beiNachricht,
    }),
    [
      konfiguriert, supabase, zustand, session, profil, profilGeladen, profilFehler, linkFehlerWeg,
      vergissLinkFehler, ladeProfil, abmelden, alleAbmelden, meldetAb, weiteresKontoAnmelden, konten, wechsleKonto, wechselt, entferneKonto,
      andereUngelesen, ladeAndereUngelesen, ladeRedaktionskonten, oeffneRedaktionskonto, kontoHinweis, ungelesen, ladeUngelesen, beiNachricht,
    ],
  )

  return (
    <PortalContext.Provider value={wert}>
      {/* inert: Solange die Frage unten offen ist, lässt sich auf der Seite
          nichts anklicken oder abschicken – das Eingegebene bleibt aber stehen. */}
      <div className="contents" inert={fremd ? true : undefined}>
        {children}
      </div>
      {fremd && (
        <div className={styles.fremdWechsel} role="alertdialog" aria-labelledby="fremd-wechsel-titel">
          <p id="fremd-wechsel-titel">
            <strong>In einem anderen Tab ist jetzt „{fremdName}“ angemeldet.</strong>
          </p>
          <p>
            Dieser Tab zeigt noch „{gezeigterName}“. Damit nichts im falschen Konto gespeichert wird, ist er gesperrt.
            Wechselst du zurück, bleibt alles stehen, was du hier eingegeben hast.
          </p>
          {fremdFehler && <p className={styles.feldFehler} role="alert">{fremdFehler}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => void zurueckWechseln()} disabled={wechselt}>
              {wechselt ? 'Wechselt …' : `Zurück zu „${gezeigterName}“`}
            </button>
            <button type="button" className="btn-ghost" onClick={folgeFremdemWechsel} disabled={wechselt}>
              Weiter als „{fremdName}“
            </button>
          </div>
        </div>
      )}
    </PortalContext.Provider>
  )
}
