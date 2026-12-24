'use client'

// Nachrichten zwischen Gästen und dem Betrieb – dieselben Unterhaltungen wie
// im Reiter „Nachrichten“ der App.
//
// Die Wege (wie in der App):
//   Liste        → Datenbank-Funktion `get_direct_conversations`
//   Verlauf      → Tabelle `direct_messages`, gefiltert auf die Unterhaltung
//   senden       → neue Zeile in `direct_messages`, danach die Funktion
//                  `send-direct-message-notification` (Push aufs Handy)
//   gelesen      → Datenbank-Funktion `mark_direct_conversation_read`
//   neue beginnen→ Datenbank-Funktion `start_direct_conversation_with_user`
// Neue Nachrichten kommen live über den Kanal im PortalProvider.
//
// Wer was lesen und schreiben darf, prüft die Datenbank: nur die beiden
// Beteiligten, und nicht mehr, sobald einer den anderen blockiert hat.

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Bild, Laedt, Meldung, cx } from './Bausteine'
import PersonenSuche, { Avatar } from './PersonenSuche'
import styles from './Portal.module.css'
import { ERLAUBTE_BILDER, ladeNachrichtenBildHoch, loescheBild } from '@/lib/portal/bilder'
import { hatGewirkt } from '@/lib/portal/admin'
import {
  MAX_NACHRICHT,
  NACHRICHT_SPALTEN,
  kurzZeit,
  tagText,
  uhrzeit,
  type Nachricht,
  type Person,
  type Profil,
  type Unterhaltung,
} from '@/lib/portal/typen'

const SEITE = '/betriebe/nachrichten'
/** So viele Nachrichten einer Unterhaltung lädt die Website höchstens. */
const MAX_VERLAUF = 300

/** Handy oder Tablet: Dort gibt es kein Umschalt + Enter – Enter macht eine neue Zeile. */
function ohneMaus(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches
}

export default function Nachrichten({ profil }: { profil: Profil }) {
  const router = useRouter()
  const offen = useSearchParams().get('c')
  const { supabase, beiNachricht, ladeUngelesen } = usePortal()

  const [liste, setListe] = useState<Unterhaltung[] | null>(null)
  const [fehler, setFehler] = useState(false)
  // Zeitpunkt des letzten Ladens – daran hängt „Heute“ / „Gestern“.
  const [stand, setStand] = useState(0)
  const [sucheOffen, setSucheOffen] = useState(false)
  const [startet, setStartet] = useState(false)
  const [startFehler, setStartFehler] = useState('')

  const ladeListe = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.rpc('get_direct_conversations')
    if (error) {
      setFehler(true)
      return
    }
    setFehler(false)
    setListe((data ?? []) as Unterhaltung[])
    setStand(Date.now())
  }, [supabase])

  // Beim Öffnen laden, und bei jeder Änderung neu – so stimmen Vorschau,
  // Reihenfolge und die Zahl der ungelesenen Nachrichten.
  useEffect(() => {
    let t = window.setTimeout(() => void ladeListe(), 0)
    // Kurz warten und bündeln: „Gelesen“ ändert oft viele Zeilen auf einmal,
    // und jede davon meldet sich einzeln.
    let langsam = 0
    const ab = beiNachricht((e) => {
      if (e.art === 'geloescht') {
        // Kann auch eine fremde Unterhaltung betreffen (siehe PortalProvider)
        // – dafür reicht ein Neuladen alle fünf Sekunden.
        if (!langsam) {
          langsam = window.setTimeout(() => {
            langsam = 0
            void ladeListe()
          }, 5000)
        }
        return
      }
      window.clearTimeout(t)
      t = window.setTimeout(() => void ladeListe(), 250)
    })
    return () => {
      window.clearTimeout(t)
      window.clearTimeout(langsam)
      ab()
    }
  }, [ladeListe, beiNachricht])

  const gelesen = useCallback(() => {
    void ladeListe()
    void ladeUngelesen()
  }, [ladeListe, ladeUngelesen])

  const beginne = async (person: Person) => {
    if (!supabase || startet) return
    setStartet(true)
    setStartFehler('')
    const { data, error } = await supabase.rpc('start_direct_conversation_with_user', { p_user_id: person.id })
    setStartet(false)
    if (error || typeof data !== 'string') {
      setStartFehler(
        // 42501: blockiert oder kein Kontakt zum Betrieb; 22023: Das Konto
        // gibt es nicht mehr. In beiden Fällen hilft ein zweiter Versuch nicht.
        error?.code === '42501' || error?.code === '22023'
          ? `${person.name} lässt sich gerade nicht anschreiben.`
          : 'Die Unterhaltung ließ sich nicht öffnen. Bitte probier es noch einmal.',
      )
      return
    }
    setSucheOffen(false)
    await ladeListe()
    router.push(`${SEITE}?c=${data}`)
  }

  const aktuelle = liste?.find((u) => u.id === offen) ?? null

  return (
    <div className={styles.post}>
      {/* Linke Spalte: alle Unterhaltungen. Auf dem Handy verschwindet sie,
          solange eine Unterhaltung offen ist. */}
      <div className={cx(styles.postListe, offen && styles.schmalWeg)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[22px]">Nachrichten</h2>
          <button type="button" className={styles.textKnopf} onClick={() => setSucheOffen((o) => !o)} aria-expanded={sucheOffen}>
            {sucheOffen ? 'Schließen' : 'Neue Nachricht'}
          </button>
        </div>

        {sucheOffen && (
          <div className="mt-4">
            <label htmlFor="empfaenger" className="label">An wen?</label>
            <PersonenSuche id="empfaenger" markiert={[]} onKlick={(p) => void beginne(p)} gesperrt={startet} />
            {startFehler ? (
              <p className={styles.feldFehler} role="alert">{startFehler}</p>
            ) : (
              <p className={styles.feldHinweis}>
                Anschreiben könnt ihr Leute, die euch folgen. Alle anderen schreiben euch zuerst – über euer Profil in
                der App.
              </p>
            )}
          </div>
        )}

        <div className="mt-4">
          {fehler && liste === null ? (
            <Meldung art="fehler">
              Die Nachrichten ließen sich gerade nicht laden. <button type="button" onClick={() => void ladeListe()}>Noch einmal versuchen</button>
            </Meldung>
          ) : liste === null ? (
            <Laedt />
          ) : liste.length === 0 ? (
            <p className="m-0 text-[14.5px] leading-relaxed text-ink-soft">
              Noch keine Nachrichten. Wenn euch jemand in der App schreibt – eine Frage zu einem Termin, eine
              Reservierung –, steht es hier.
            </p>
          ) : (
            <ul className={styles.gespraeche}>
              {liste.map((u) => {
                const vonUns = u.last_sender_id === profil.id
                return (
                  <li key={u.id}>
                    <Link
                      href={`${SEITE}?c=${u.id}`}
                      scroll={false}
                      className={cx(styles.gespraech, u.id === offen && styles.gewaehlt)}
                      aria-current={u.id === offen ? 'true' : undefined}
                    >
                      <Avatar person={{ name: u.counterpart_name, avatar: u.counterpart_avatar_url }} />
                      <span className={styles.gespraechText}>
                        <strong>{u.counterpart_name}</strong>
                        <small className={cx(u.unread_count > 0 && styles.neu)}>
                          {u.last_message_preview
                            ? `${vonUns ? 'Ihr: ' : ''}${u.last_message_preview === '📷' ? 'Foto' : u.last_message_preview}`
                            : 'Noch keine Nachricht'}
                        </small>
                      </span>
                      <span className={styles.gespraechRand}>
                        {u.last_message_at && <small>{kurzZeit(u.last_message_at, stand)}</small>}
                        {u.unread_count > 0 && (
                          <span className={styles.zaehler} aria-label={`${u.unread_count} ungelesen`}>{u.unread_count}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Rechte Spalte: die offene Unterhaltung. */}
      <div className={cx(styles.postVerlauf, !offen && styles.schmalWeg)}>
        {!offen ? (
          <div className={styles.verlaufLeer}>Wähl links eine Unterhaltung aus.</div>
        ) : liste === null ? (
          <Laedt />
        ) : !aktuelle ? (
          <Meldung art="fehler">
            Diese Unterhaltung gibt es nicht (mehr). <Link href={SEITE}>Alle Unterhaltungen</Link>
          </Meldung>
        ) : (
          // key: Beim Wechsel der Unterhaltung startet der Verlauf frisch.
          <Verlauf key={aktuelle.id} unterhaltung={aktuelle} profil={profil} onGelesen={gelesen} />
        )}
      </div>
    </div>
  )
}

function sendeFehler(fehler: { code?: string } | null): string {
  // 42501: Die Datenbank lässt das Schreiben nicht (mehr) zu – einer der
  // beiden hat den anderen blockiert oder das Konto gibt es nicht mehr.
  if (fehler?.code === '42501') return 'In dieser Unterhaltung lässt sich nichts mehr senden.'
  // P0001: mehr als 20 Nachrichten in einer Minute.
  if (fehler?.code === 'P0001') return 'Das waren viele Nachrichten auf einmal. Bitte warte einen Moment.'
  return 'Die Nachricht ließ sich nicht senden. Bitte probier es noch einmal.'
}

function Verlauf({
  unterhaltung,
  profil,
  onGelesen,
}: {
  unterhaltung: Unterhaltung
  profil: Profil
  onGelesen: () => void
}) {
  const { supabase, beiNachricht } = usePortal()
  const id = unterhaltung.id

  const [nachrichten, setNachrichten] = useState<Nachricht[] | null>(null)
  const [stand, setStand] = useState(0)
  const [text, setText] = useState('')
  const [sendet, setSendet] = useState(false)
  const [meldung, setMeldung] = useState('')
  const [loeschFrage, setLoeschFrage] = useState<string | null>(null)
  const kasten = useRef<HTMLDivElement>(null)
  // Zählt jede Änderung am Verlauf, die von hier oder live vom Server kommt.
  // Das stille Nachladen merkt daran, ob seine Antwort schon überholt ist.
  const aenderungen = useRef(0)
  const geladen = useRef(false)

  const markiereGelesen = useCallback(async () => {
    if (!supabase) return
    await supabase.rpc('mark_direct_conversation_read', { p_conversation_id: id })
    onGelesen()
  }, [supabase, id, onGelesen])

  // Verlauf laden: die letzten 300 Nachrichten, älteste oben.
  const ladeVerlauf = useCallback(async () => {
    if (!supabase) return
    // Bis zu drei Anläufe: Kommt während einer Anfrage eine Nachricht dazu
    // (gesendet oder live empfangen), ist die Antwort veraltet – sie würde
    // die neue Nachricht wieder aus dem Verlauf nehmen. Dann gleich noch
    // einmal fragen statt auf den nächsten Takt zu warten.
    for (let anlauf = 1; anlauf <= 3; anlauf++) {
      const standVorher = aenderungen.current
      const { data, error } = await supabase
        .from('direct_messages')
        .select(NACHRICHT_SPALTEN)
        .eq('conversation_id', id)
        .order('created_at', { ascending: false })
        .limit(MAX_VERLAUF)
      if (error) {
        // Beim ersten Laden melden; beim stillen Nachladen bleibt stehen, was da ist.
        if (!geladen.current) {
          setMeldung('Der Verlauf ließ sich nicht laden. Bitte lad die Seite neu.')
          setNachrichten((alle) => alle ?? [])
        }
        return
      }
      const ueberholt = standVorher !== aenderungen.current
      if (ueberholt && anlauf < 3) continue
      // Auch der dritte Anlauf überholt: Steht schon ein Verlauf da, bleibt
      // er stehen (der nächste Takt holt alles). Beim allerersten Laden wird
      // die Antwort trotzdem gezeigt – besser als eine leere Seite.
      if (ueberholt && geladen.current) return
      geladen.current = true
      const zeilen = ((data ?? []) as unknown as Nachricht[]).slice().reverse()
      setNachrichten(zeilen)
      setStand(Date.now())
      if (document.visibilityState === 'visible' && zeilen.some((n) => n.sender_id !== profil.id && !n.read_at)) {
        void markiereGelesen()
      }
      return
    }
  }, [supabase, id, profil.id, markiereGelesen])

  // Beim Öffnen laden. Zur Sicherheit auch alle 30 Sekunden und wenn man
  // zum Tab zurückkommt – falls die Live-Verbindung einmal abgerissen ist.
  useEffect(() => {
    const nachsehen = () => {
      if (document.visibilityState === 'visible') void ladeVerlauf()
    }
    const start = window.setTimeout(() => void ladeVerlauf(), 0)
    const takt = window.setInterval(nachsehen, 30_000)
    document.addEventListener('visibilitychange', nachsehen)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(takt)
      document.removeEventListener('visibilitychange', nachsehen)
    }
  }, [ladeVerlauf])

  // Live: neue, geänderte und gelöschte Nachrichten dieser Unterhaltung.
  useEffect(() => {
    return beiNachricht((e) => {
      if (e.art === 'geloescht') {
        aenderungen.current += 1
        setNachrichten((alle) => alle?.filter((n) => n.id !== e.id) ?? alle)
        return
      }
      const n = e.nachricht
      if (n.conversation_id !== id) return
      aenderungen.current += 1
      setStand(Date.now())
      setNachrichten((alle) => {
        if (!alle) return alle
        // Die eigene Nachricht kann schon da sein (Antwort des Servers aufs Senden).
        if (alle.some((x) => x.id === n.id)) return alle.map((x) => (x.id === n.id ? n : x))
        // Angehängt wird nur wirklich Neues. Eine Änderung an einer älteren
        // Nachricht, die hier gar nicht geladen ist, gehört nicht ans Ende.
        return e.art === 'neu' ? [...alle, n] : alle
      })
      // Kommt etwas herein, während die Unterhaltung sichtbar ist, gilt es als gelesen.
      if (e.art === 'neu' && n.sender_id !== profil.id && document.visibilityState === 'visible') void markiereGelesen()
    })
  }, [beiNachricht, id, profil.id, markiereGelesen])

  // Bei neuen Nachrichten ans Ende springen.
  const anzahl = nachrichten?.length ?? 0
  useEffect(() => {
    const k = kasten.current
    if (k) k.scrollTop = k.scrollHeight
  }, [anzahl])

  const fuegeEin = (n: Nachricht) => {
    aenderungen.current += 1
    setNachrichten((alle) => (alle && !alle.some((x) => x.id === n.id) ? [...alle, n] : alle))
    setStand(Date.now())
  }

  const benachrichtige = (vorschau: string) => {
    if (!supabase) return
    // Push aufs Handy des Gastes. Scheitert das, ist die Nachricht trotzdem da.
    void supabase.functions
      .invoke('send-direct-message-notification', { body: { conversation_id: id, message_text: vorschau } })
      .then(() => undefined, () => undefined)
  }

  const senden = async () => {
    const inhalt = text.trim()
    if (!supabase || !inhalt || sendet) return
    setSendet(true)
    setMeldung('')
    const { data, error } = await supabase
      .from('direct_messages')
      .insert({ conversation_id: id, sender_id: profil.id, message_text: inhalt })
      .select(NACHRICHT_SPALTEN)
      .single()
    setSendet(false)
    if (error || !data) {
      setMeldung(sendeFehler(error))
      return
    }
    setText('')
    fuegeEin(data as unknown as Nachricht)
    benachrichtige(inhalt)
  }

  const bildSenden = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0]
    e.target.value = ''
    if (!datei || !supabase || sendet) return
    setSendet(true)
    setMeldung('')
    try {
      const adresse = await ladeNachrichtenBildHoch(supabase, id, profil.id, datei)
      // Eine Bild-Nachricht hat leeren Text – so verlangt es die Datenbank.
      const { data, error } = await supabase
        .from('direct_messages')
        .insert({ conversation_id: id, sender_id: profil.id, message_text: '', image_url: adresse })
        .select(NACHRICHT_SPALTEN)
        .single()
      if (error || !data) {
        void loescheBild(supabase, adresse)
        setMeldung(sendeFehler(error))
      } else {
        fuegeEin(data as unknown as Nachricht)
        benachrichtige('📷 Foto')
      }
    } catch {
      setMeldung('Das Bild ließ sich nicht hochladen. Erlaubt sind JPG, PNG und WebP bis 5 MB.')
    }
    setSendet(false)
  }

  const loeschen = async (n: Nachricht) => {
    if (!supabase) return
    setLoeschFrage(null)
    // Ein Löschbefehl, den die Datenbank nicht zulässt, meldet keinen Fehler –
    // er löscht nur nichts. Deshalb die gelöschte Zeile zurückgeben lassen
    // und nachzählen, bevor Nachricht und Bild hier verschwinden.
    const antwort = await supabase.from('direct_messages').delete().eq('id', n.id).select('id')
    if (!hatGewirkt(antwort)) {
      setMeldung('Die Nachricht ließ sich nicht löschen.')
      return
    }
    aenderungen.current += 1
    setNachrichten((alle) => alle?.filter((x) => x.id !== n.id) ?? alle)
    if (n.image_url) void loescheBild(supabase, n.image_url)
    // Vorschau in der Liste und Zähler gleich nachziehen.
    onGelesen()
  }

  // Unter der letzten eigenen Nachricht steht, ob sie gelesen wurde.
  const letzteEigene = nachrichten?.findLast((n) => n.sender_id === profil.id)?.id

  return (
    <div className={styles.verlauf}>
      <div className={styles.verlaufKopf}>
        <Link href={SEITE} className={styles.zurueck} aria-label="Alle Unterhaltungen">←</Link>
        <Avatar person={{ name: unterhaltung.counterpart_name, avatar: unterhaltung.counterpart_avatar_url }} />
        <strong>{unterhaltung.counterpart_name}</strong>
      </div>

      <div className={styles.verlaufInhalt} ref={kasten} role="log" aria-label={`Unterhaltung mit ${unterhaltung.counterpart_name}`}>
        {nachrichten === null ? (
          <Laedt />
        ) : nachrichten.length === 0 ? (
          <p className={styles.verlaufLeer}>Noch keine Nachricht. Schreibt die erste.</p>
        ) : (
          <>
          {nachrichten.length >= MAX_VERLAUF && (
            <p className={styles.verlaufLeer}>Ältere Nachrichten stehen in der App.</p>
          )}
          {nachrichten.map((n, i) => {
            const eigen = n.sender_id === profil.id
            const vorher = nachrichten[i - 1]
            const neuerTag = !vorher || new Date(vorher.created_at).toDateString() !== new Date(n.created_at).toDateString()
            return (
              <div key={n.id}>
                {neuerTag && <div className={styles.tagTrenner}>{tagText(n.created_at, stand)}</div>}
                <div className={cx(styles.zeile, eigen && styles.eigen)}>
                  <div className={cx(styles.blase, n.image_url && styles.mitBild)}>
                    {n.image_url ? <Bild adresse={n.image_url} alt="Gesendetes Foto" /> : n.message_text}
                  </div>
                  <div className={styles.blaseFuss}>
                    {uhrzeit(n.created_at)}
                    {eigen && n.id === letzteEigene && n.read_at && ' · gelesen'}
                    {eigen && loeschFrage !== n.id && (
                      <button type="button" onClick={() => setLoeschFrage(n.id)}>Löschen</button>
                    )}
                    {eigen && loeschFrage === n.id && (
                      <>
                        <button type="button" className={styles.rot} onClick={() => void loeschen(n)}>Wirklich löschen</button>
                        <button type="button" onClick={() => setLoeschFrage(null)}>Doch nicht</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
          </>
        )}
      </div>

      <form
        className={styles.verlaufFuss}
        onSubmit={(e) => {
          e.preventDefault()
          void senden()
        }}
      >
        {meldung && <div className="mb-3"><Meldung art="fehler">{meldung}</Meldung></div>}
        <div className={styles.schreiben}>
          <label className={styles.bildKnopf} title="Foto senden">
            <span aria-hidden="true">＋</span>
            <span className={styles.unsichtbar}>Foto senden</span>
            <input type="file" accept={ERLAUBTE_BILDER} className={styles.unsichtbar} onChange={bildSenden} disabled={sendet} />
          </label>
          <textarea
            className="field resize-none"
            rows={2}
            maxLength={MAX_NACHRICHT}
            placeholder="Nachricht schreiben"
            aria-label="Nachricht"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter sendet, Umschalt+Enter macht eine neue Zeile. Auf dem
              // Handy bleibt Enter ein Zeilenumbruch; gesendet wird mit dem Knopf.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !ohneMaus()) {
                e.preventDefault()
                void senden()
              }
            }}
          />
          <button type="submit" className="btn" disabled={sendet || !text.trim()}>
            {sendet ? 'Sendet …' : 'Senden'}
          </button>
        </div>
        <p className={styles.feldHinweis}>
          <span className={styles.nurMaus}>Enter sendet, Umschalt + Enter macht eine neue Zeile.</span>
          {text.length > MAX_NACHRICHT - 100 && ` ${text.length} / ${MAX_NACHRICHT} Zeichen.`}
        </p>
      </form>
    </div>
  )
}
