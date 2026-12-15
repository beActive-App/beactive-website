'use client'

// Der Unternehmensbereich spricht direkt aus dem Browser mit Supabase – mit
// demselben öffentlichen Schlüssel wie die App. Was ein angemeldetes
// Unternehmen lesen und ändern darf, entscheidet die Datenbank (Row Level
// Security), nicht diese Website. Zugangsdaten laufen deshalb nie über
// unseren Webserver.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { Nachricht, Profil } from '@/lib/portal/typen'
import { PROFIL_SPALTEN } from '@/lib/portal/typen'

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
  abmelden: () => Promise<void>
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
        storageKey: 'beactive-betriebe',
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
  // Wer gerade auf Nachrichten wartet (die Nachrichten-Seite). Ein ref, weil
  // sich die Liste ändern darf, ohne dass die Seite neu gezeichnet wird.
  const hoerer = useRef(new Set<(e: NachrichtenEreignis) => void>())

  const userId = session?.user.id ?? null

  // Sitzung beobachten: Anmelden, Abmelden, automatisches Erneuern. Der erste
  // Aufruf kommt sofort mit dem, was im Browser gespeichert ist.
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_ereignis, neu) => {
      setSession(neu)
      setZustand(neu ? 'angemeldet' : 'abgemeldet')
      if (!neu) {
        setProfil(null)
        setProfilGeladen(false)
        setUngelesen(0)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [supabase])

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
    if (error) {
      setProfilFehler('Dein Profil ließ sich gerade nicht laden.')
    } else {
      setProfil((data as Profil | null) ?? null)
    }
    setProfilGeladen(true)
  }, [supabase, userId])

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
    if (typeof data === 'number') setUngelesen(data)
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

  const abmelden = useCallback(async () => {
    if (!supabase) return
    // scope 'local': nur dieser Browser wird abgemeldet, die App auf dem
    // Handy bleibt angemeldet.
    await supabase.auth.signOut({ scope: 'local' })
  }, [supabase])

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
      ungelesen,
      ladeUngelesen,
      beiNachricht,
    }),
    [konfiguriert, supabase, zustand, session, profil, profilGeladen, profilFehler, linkFehlerWeg, vergissLinkFehler, ladeProfil, abmelden, ungelesen, ladeUngelesen, beiNachricht],
  )

  return <PortalContext.Provider value={wert}>{children}</PortalContext.Provider>
}
