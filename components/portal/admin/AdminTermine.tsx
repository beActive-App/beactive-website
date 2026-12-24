'use client'

// „Termine verwalten“ – wie AdminEventsView und AdminEventChatView in der
// App. Ohne ?id= alle Termine (auch private und die fremder Konten), mit
// ?id= ein Termin: ansehen, Teilnehmer entfernen, Chat moderieren, löschen.

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { usePortal } from '../PortalProvider'
import { Bild, Laedt, Meldung, cx } from '../Bausteine'
import styles from '../Portal.module.css'
import { AdminNavi, Rueckfrage } from './AdminBausteine'
import { zeitraumText, MAX_NACHRICHT } from '@/lib/portal/typen'
import {
  ADMIN_TERMIN_SPALTEN,
  CHAT_SPALTEN,
  datumZeit,
  entferneTeilnehmer,
  ladeAlle,
  loescheChatNachricht,
  loescheTermin,
  schreibeChat,
  zielgruppeText,
  type AdminTermin,
  type ChatNachricht,
  type Teilnehmer,
} from '@/lib/portal/admin'

const SEITE = '/betriebe/admin/termine'

export default function AdminTermineSeite() {
  const params = useSearchParams()
  const id = params.get('id') ?? ''
  const von = params.get('von') ?? ''
  return (
    <div>
      <AdminNavi aktiv={SEITE} />
      {id ? <TerminDetail key={id} id={id} /> : <TerminListe key={von} von={von} />}
    </div>
  )
}

// ── Liste ─────────────────────────────────────────────────────────────

type Zeit = 'kommend' | 'vergangen'

function TerminListe({ von }: { von: string }) {
  const { supabase } = usePortal()
  const [zeit, setZeit] = useState<Zeit>('kommend')
  // `termine: null` heißt: Das Laden für diese Auswahl ist gescheitert. Der
  // Fehler hängt so an der Auswahl – wer umschaltet, lädt neu.
  const [geladen, setGeladen] = useState<{ fuer: Zeit; termine: AdminTermin[] | null } | null>(null)
  const [namen, setNamen] = useState<Record<string, string>>({})
  const [suche, setSuche] = useState('')
  const [mitAutomatik, setMitAutomatik] = useState(false)
  const [anzahl, setAnzahl] = useState(50)

  // Die Namen aller Konten, damit bei jedem Termin steht, von wem er ist.
  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void ladeAlle<{ id: string; full_name: string | null }>((a, b) =>
      supabase.from('profiles').select('id, full_name', { count: 'exact' }).order('id').range(a, b),
    ).then((profile) => {
      if (!aktuell || !profile) return
      const n: Record<string, string> = {}
      for (const p of profile) n[p.id] = p.full_name?.trim() || 'Ohne Namen'
      setNamen(n)
    })
    return () => {
      aktuell = false
    }
  }, [supabase])

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void (async () => {
      const jetzt = new Date().toISOString()
      const basis = () => {
        const abfrage = supabase.from('events').select(ADMIN_TERMIN_SPALTEN, { count: 'exact' }).is('deleted_at', null)
        return von ? abfrage.eq('creator_id', von) : abfrage
      }
      let termine: AdminTermin[] | null
      if (zeit === 'kommend') {
        // Die nächsten zuerst – und alle, auch wenn es über 1000 sind.
        termine = await ladeAlle<AdminTermin>((a, b) =>
          basis().gt('ends_at', jetzt).order('starts_at', { ascending: true }).order('id').range(a, b),
        )
      } else {
        // Die jüngsten zuerst; hier reichen die letzten 500 (steht dabei).
        const { data, error } = await basis().lte('ends_at', jetzt).order('starts_at', { ascending: false }).limit(500)
        termine = error ? null : ((data ?? []) as unknown as AdminTermin[])
      }
      if (aktuell) setGeladen({ fuer: zeit, termine })
    })()
    return () => {
      aktuell = false
    }
  }, [supabase, zeit, von])

  const stand = geladen && geladen.fuer === zeit ? geladen : null
  const termine = stand?.termine ?? null
  const fehler = stand !== null && stand.termine === null
  const wort = suche.trim().toLowerCase()
  const treffer = (termine ?? []).filter((t) => {
    if (t.is_auto_posted && !mitAutomatik) return false
    if (!wort) return true
    return [t.title, t.city, t.location_title, t.category, namen[t.creator_id], t.organizer_name].some((x) =>
      (x ?? '').toLowerCase().includes(wort),
    )
  })
  const automatische = (termine ?? []).filter((t) => t.is_auto_posted).length

  return (
    <div>
      <h2 className="text-[24px]">Termine verwalten</h2>
      {von && (
        <p className="mb-0 mt-2 text-[14.5px] text-ink-soft">
          Nur Termine von „{namen[von] ?? 'diesem Konto'}“.{' '}
          <Link href={SEITE} className="text-accent underline underline-offset-4">Alle Termine zeigen</Link>
        </p>
      )}
      <div className="mt-5 flex flex-col gap-3">
        <div className={styles.auswahl}>
          {(['kommend', 'vergangen'] as const).map((z) => (
            <button
              key={z}
              type="button"
              className={styles.chip}
              aria-pressed={zeit === z}
              onClick={() => {
                setZeit(z)
                setAnzahl(50)
              }}
            >
              {z === 'kommend' ? 'Kommende' : 'Vergangene'}
            </button>
          ))}
        </div>
        <label htmlFor="termin-suche" className={styles.unsichtbar}>Termine suchen</label>
        <input
          id="termin-suche"
          type="search"
          className="field"
          placeholder="Titel, Ort oder Konto"
          value={suche}
          onChange={(e) => {
            setSuche(e.target.value)
            setAnzahl(50)
          }}
        />
        <label className={styles.haken}>
          <input type="checkbox" checked={mitAutomatik} onChange={(e) => setMitAutomatik(e.target.checked)} />
          <span>
            Automatische Einträge aus Öffnungszeiten zeigen{termine ? ` (${automatische})` : ''}
          </span>
        </label>
      </div>

      {fehler ? (
        <div className="mt-5">
          <Meldung art="fehler">
            Die Termine ließen sich gerade nicht laden. Schalte zwischen „Kommende“ und „Vergangene“ um oder lad die
            Seite neu.
          </Meldung>
        </div>
      ) : termine === null ? (
        <Laedt />
      ) : (
        <>
          <p className={styles.feldHinweis} role="status">
            {treffer.length} {treffer.length === 1 ? 'Termin' : 'Termine'}
            {zeit === 'vergangen' && termine.length === 500 ? ' (die letzten 500 vergangenen)' : ''}
          </p>
          <ul className={cx(styles.liste, 'mt-4')}>
            {treffer.slice(0, anzahl).map((t) => (
              <li key={t.id}>
                <Link href={`${SEITE}?id=${t.id}`} className={styles.eintrag}>
                  <div>
                    <div className={styles.eintragZeit}>{zeitraumText(t.starts_at, t.ends_at)}</div>
                    <div className={styles.eintragTitel}>{t.title}</div>
                    <div className={styles.eintragOrt}>
                      {[namen[t.creator_id], t.location_title || t.city].filter(Boolean).join(' · ')}
                    </div>
                    <div className={styles.marken}>
                      <span className={styles.marke}>{zielgruppeText(t.audience)}</span>
                      {t.category && t.category !== 'business' && <span className={styles.marke}>{t.category}</span>}
                      {t.is_discounted && <span className={cx(styles.marke, styles.rabatt)}>Angebot</span>}
                      {t.is_auto_posted && <span className={styles.marke}>automatisch</span>}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          {treffer.length === 0 && <p className={styles.feldHinweis}>Kein Termin gefunden.</p>}
          {treffer.length > anzahl && (
            <button type="button" className="btn-ghost mt-5" onClick={() => setAnzahl(anzahl + 50)}>
              Weitere anzeigen
            </button>
          )}
        </>
      )}
    </div>
  )
}

// ── Ein Termin ────────────────────────────────────────────────────────

function TerminDetail({ id }: { id: string }) {
  const { supabase, session } = usePortal()
  const [geladen, setGeladen] = useState<{ termin: AdminTermin | null; von: string; fehler: boolean } | null>(null)
  const [loeschFrage, setLoeschFrage] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [hinweis, setHinweis] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const [runde, setRunde] = useState(0)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void (async () => {
      // Ohne Filter auf „gelöscht“: Ein gemeldeter Termin kann inzwischen
      // gelöscht sein – dann steht das dabei.
      const { data, error } = await supabase.from('events').select(ADMIN_TERMIN_SPALTEN).eq('id', id).maybeSingle()
      const termin = (data as unknown as AdminTermin | null) ?? null
      let von = ''
      if (termin) {
        const { data: p } = await supabase.from('profiles').select('full_name').eq('id', termin.creator_id).maybeSingle()
        von = (p as { full_name: string | null } | null)?.full_name?.trim() ?? ''
      }
      if (aktuell) setGeladen({ termin, von, fehler: Boolean(error) })
    })()
    return () => {
      aktuell = false
    }
  }, [supabase, id, runde])

  const zurueck = (
    <p className="m-0 mb-5">
      <Link href={SEITE} className="text-accent underline underline-offset-4">← Alle Termine</Link>
    </p>
  )

  if (!geladen) return <Laedt />
  if (geladen.fehler || !geladen.termin) {
    return (
      <div>
        {zurueck}
        <Meldung art="fehler">
          {geladen.fehler ? 'Der Termin ließ sich gerade nicht laden.' : 'Diesen Termin gibt es nicht.'}
        </Meldung>
      </div>
    )
  }

  const t = geladen.termin
  const adminId = session?.user.id ?? ''

  const loeschen = async () => {
    if (!supabase || laeuft) return
    setLaeuft(true)
    const ok = await loescheTermin(supabase, t)
    setLaeuft(false)
    setLoeschFrage(false)
    setHinweis(
      ok
        ? { art: 'ok', text: 'Der Termin ist gelöscht. Veranstalter und Teilnehmer bekommen eine Mitteilung.' }
        : { art: 'fehler', text: 'Das Löschen hat nicht geklappt. Bitte versuch es noch einmal.' },
    )
    if (ok) setRunde((r) => r + 1)
  }

  return (
    <div>
      {zurueck}
      <div className={styles.eintragZeit}>{zeitraumText(t.starts_at, t.ends_at)}</div>
      <h2 className="mt-1 text-[24px] [overflow-wrap:anywhere]">{t.title}</h2>
      <p className="mb-0 mt-2 text-[14.5px] text-ink-soft">
        Von{' '}
        <Link href={`/betriebe/admin/nutzer?id=${t.creator_id}`} className="text-accent underline underline-offset-4">
          {geladen.von || 'unbekanntem Konto'}
        </Link>
        {(t.location_title || t.city) && ` · ${[t.location_title, t.city].filter(Boolean).join(', ')}`}
      </p>
      <div className={styles.marken}>
        <span className={styles.marke}>{zielgruppeText(t.audience)}</span>
        {t.category && t.category !== 'business' && <span className={styles.marke}>{t.category}</span>}
        {t.is_discounted && <span className={cx(styles.marke, styles.rabatt)}>Angebot</span>}
        {t.is_auto_posted && <span className={styles.marke}>automatisch</span>}
        <span className={styles.marke}>{t.max_participants === 0 ? 'ohne Platzlimit' : `${t.max_participants} Plätze`}</span>
        {t.deleted_at && <span className={cx(styles.marke, styles.rabatt)}>Gelöscht</span>}
      </div>

      {hinweis && (
        <div className="mt-5">
          <Meldung art={hinweis.art}>{hinweis.text}</Meldung>
        </div>
      )}

      {t.description?.trim() && <p className={styles.adminText}>{t.description}</p>}
      {t.organizer_name && <p className={styles.feldHinweis}>Veranstalter: {t.organizer_name}</p>}
      {t.source_url && (
        <p className={styles.feldHinweis}>
          Quelle:{' '}
          <a href={t.source_url} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-4">
            {t.source_url}
          </a>
        </p>
      )}
      {(t.event_images ?? []).length > 0 && (
        <div className={cx(styles.bilder, 'mt-4')}>
          {(t.event_images ?? []).map((b) => (
            <div key={b} className={styles.kachel}>
              <Bild adresse={b} alt="" />
            </div>
          ))}
        </div>
      )}

      {!t.deleted_at && (
        <div className="mt-6">
          <button type="button" className={cx(styles.textKnopf, styles.rot)} aria-expanded={loeschFrage} onClick={() => setLoeschFrage(!loeschFrage)}>
            Termin löschen
          </button>
          {loeschFrage && (
            <Rueckfrage
              titel={`„${t.title}“ löschen?`}
              text="Der Termin verschwindet für alle. Der Veranstalter und alle Teilnehmer bekommen eine Mitteilung, dass er entfernt wurde."
              knopf="Löschen"
              laeuft={laeuft}
              onJa={() => void loeschen()}
              onNein={() => setLoeschFrage(false)}
            />
          )}
        </div>
      )}

      <TeilnehmerListe eventId={t.id} geloescht={Boolean(t.deleted_at)} />
      <Chat eventId={t.id} adminId={adminId} geloescht={Boolean(t.deleted_at)} />
    </div>
  )
}

function TeilnehmerListe({ eventId, geloescht }: { eventId: string; geloescht: boolean }) {
  const { supabase } = usePortal()
  const [liste, setListe] = useState<Teilnehmer[] | null>(null)
  const [frage, setFrage] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  // Die Abfrage ist gescheitert – etwas anderes als „niemand hat zugesagt“.
  const [ladeFehler, setLadeFehler] = useState(false)

  useEffect(() => {
    // Für gelöschte Termine gibt die Datenbank keine Teilnehmer mehr heraus.
    if (!supabase || geloescht) return
    let aktuell = true
    void supabase.rpc('get_event_participant_profiles', { p_event_id: eventId }).then(
      ({ data, error }) => {
        if (!aktuell) return
        if (error || !Array.isArray(data)) setLadeFehler(true)
        else {
          setLadeFehler(false)
          setListe(data as Teilnehmer[])
        }
      },
      () => {
        if (aktuell) setLadeFehler(true)
      },
    )
    return () => {
      aktuell = false
    }
  }, [supabase, eventId, geloescht])

  const entfernen = async (userId: string) => {
    if (!supabase || laeuft) return
    setLaeuft(true)
    setFehler('')
    const ok = await entferneTeilnehmer(supabase, eventId, userId)
    setLaeuft(false)
    setFrage(null)
    if (ok) setListe((alt) => (alt ?? []).filter((x) => x.user_id !== userId))
    else setFehler('Das Entfernen hat nicht geklappt. Bitte versuch es noch einmal.')
  }

  return (
    <div className={cx(styles.abschnitt, 'mt-8')}>
      <h2>Teilnehmer{!geloescht && liste && liste.length > 0 ? ` (${liste.length})` : ''}</h2>
      {fehler && (
        <div className="mt-3">
          <Meldung art="fehler">{fehler}</Meldung>
        </div>
      )}
      {geloescht ? (
        <p className={styles.text}>Der Termin ist gelöscht – wer zugesagt hatte, lässt sich nicht mehr abrufen.</p>
      ) : ladeFehler ? (
        <div className="mt-3">
          <Meldung art="fehler">Die Teilnehmer ließen sich gerade nicht laden. Bitte lad die Seite neu.</Meldung>
        </div>
      ) : liste === null ? (
        <p className={styles.text}>Lädt …</p>
      ) : liste.length === 0 ? (
        <p className={styles.text}>Niemand hat zugesagt.</p>
      ) : (
        <ul className={cx(styles.kontenListe, 'mt-3')}>
          {liste.map((p) => {
            const name = p.full_name?.trim() || 'Ohne Namen'
            return (
              <li key={p.user_id}>
                <div className={styles.kontoZeile}>
                  <span className={styles.avatar} aria-hidden="true">
                    <span>{name.charAt(0).toUpperCase()}</span>
                    {p.avatar_url && <Bild adresse={p.avatar_url} alt="" />}
                  </span>
                  <span className={styles.kontoText}>
                    <strong>
                      <Link href={`/betriebe/admin/nutzer?id=${p.user_id}`}>{name}</Link>
                    </strong>
                    <span>{[p.city, `dabei seit ${datumZeit(p.created_at)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                  <button
                    type="button"
                    className={styles.kontoWeg}
                    aria-label={`${name} aus dem Termin entfernen`}
                    aria-expanded={frage === p.user_id}
                    onClick={() => setFrage(frage === p.user_id ? null : p.user_id)}
                  >
                    Entfernen
                  </button>
                </div>
                {frage === p.user_id && (
                  <Rueckfrage
                    titel={`„${name}“ entfernen?`}
                    text="Die Zusage zu diesem Termin wird gelöscht. Das Konto selbst bleibt unverändert."
                    knopf="Entfernen"
                    laeuft={laeuft}
                    onJa={() => void entfernen(p.user_id)}
                    onNein={() => setFrage(null)}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ── Chat-Moderation ───────────────────────────────────────────────────

/** So viele Nachrichten zeigt die Moderation höchstens – die neuesten. */
const CHAT_GRENZE = 1000

function Chat({ eventId, adminId, geloescht }: { eventId: string; adminId: string; geloescht: boolean }) {
  const { supabase } = usePortal()
  const [nachrichten, setNachrichten] = useState<ChatNachricht[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [frage, setFrage] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [text, setText] = useState('')
  const [sendet, setSendet] = useState(false)
  const [runde, setRunde] = useState(0)
  const kasten = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void supabase
      .from('event_chat_messages')
      .select(CHAT_SPALTEN)
      .eq('event_id', eventId)
      .is('deleted_at', null)
      // Die neuesten 1000 holen (neueste zuerst) und für die Anzeige umdrehen.
      // Andersherum fehlten in einem sehr langen Chat gerade die neuesten.
      .order('created_at', { ascending: false })
      .limit(CHAT_GRENZE)
      .then(({ data, error }) => {
        if (!aktuell) return
        if (error) setFehler('Der Chat ließ sich gerade nicht laden.')
        else {
          setFehler('')
          setNachrichten(((data ?? []) as unknown as ChatNachricht[]).reverse())
        }
      })
    return () => {
      aktuell = false
    }
  }, [supabase, eventId, runde])

  // Nach dem Laden und nach jeder neuen Nachricht ans Ende springen. Nur
  // der Kasten wird verschoben, nicht die Seite (wie auf der Nachrichten-Seite).
  const anzahl = nachrichten?.length ?? 0
  useEffect(() => {
    const k = kasten.current
    if (k) k.scrollTop = k.scrollHeight
  }, [anzahl])

  const loeschen = async (n: ChatNachricht) => {
    if (!supabase || laeuft) return
    setLaeuft(true)
    setFehler('')
    const ok = await loescheChatNachricht(supabase, n)
    setLaeuft(false)
    setFrage(null)
    if (ok) setNachrichten((alt) => (alt ?? []).filter((x) => x.id !== n.id))
    else setFehler('Das Löschen hat nicht geklappt. Bitte versuch es noch einmal.')
  }

  const senden = async (e: React.FormEvent) => {
    e.preventDefault()
    const inhalt = text.trim()
    if (!supabase || !adminId || !inhalt || sendet) return
    setSendet(true)
    setFehler('')
    const neu = await schreibeChat(supabase, eventId, adminId, inhalt)
    setSendet(false)
    if (!neu) {
      setFehler('Die Nachricht ließ sich nicht senden. Bitte versuch es noch einmal.')
      return
    }
    setText('')
    setNachrichten((alt) => [...(alt ?? []), neu])
  }

  return (
    <div className={styles.abschnitt}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[20px]">Chat{anzahl > 0 ? ` (${anzahl})` : ''}</h2>
        <button type="button" className={styles.textKnopf} onClick={() => setRunde((r) => r + 1)}>
          Aktualisieren
        </button>
      </div>
      {fehler && (
        <div className="mt-3">
          <Meldung art="fehler">{fehler}</Meldung>
        </div>
      )}
      <div className={cx(styles.verlauf, styles.adminChat, 'mt-4')}>
        <div ref={kasten} className={styles.verlaufInhalt}>
          {nachrichten === null ? (
            <p className={styles.verlaufLeer}>Lädt …</p>
          ) : nachrichten.length === 0 ? (
            <p className={styles.verlaufLeer}>In diesem Chat steht noch nichts.</p>
          ) : (
            <>
              {nachrichten.length >= CHAT_GRENZE && (
                <p className={styles.tagTrenner}>Ältere Nachrichten sind hier nicht mehr zu sehen.</p>
              )}
              {nachrichten.map((n) => {
              const eigen = n.sender_id === adminId
              return (
                <div key={n.id} className={cx(styles.zeile, eigen && styles.eigen)}>
                  <div className={cx(styles.blase, n.image_url && !n.message_text && styles.mitBild)}>
                    {n.image_url && <Bild adresse={n.image_url} alt="Bild im Chat" />}
                    {n.message_text}
                    {n.poll_id && !n.message_text && 'Umfrage'}
                  </div>
                  <div className={styles.blaseFuss}>
                    <span>
                      {n.sender_display_name?.trim() || 'Unbekannt'} · {datumZeit(n.created_at)}
                    </span>
                    {frage === n.id ? (
                      <>
                        <button type="button" className={styles.rot} onClick={() => void loeschen(n)} disabled={laeuft}>
                          {laeuft ? 'Löscht …' : 'Endgültig löschen'}
                        </button>
                        <button type="button" onClick={() => setFrage(null)} disabled={laeuft}>Abbrechen</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setFrage(n.id)}>Löschen</button>
                    )}
                  </div>
                </div>
              )
            })}
            </>
          )}
        </div>
        {!geloescht && (
          <form className={styles.verlaufFuss} onSubmit={(e) => void senden(e)}>
            <div className={styles.schreiben}>
              <label htmlFor="admin-chat" className={styles.unsichtbar}>Als Admin schreiben</label>
              <textarea
                id="admin-chat"
                className="field"
                rows={1}
                maxLength={MAX_NACHRICHT}
                placeholder="Als Admin schreiben …"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button type="submit" className="btn" disabled={sendet || !text.trim()}>
                {sendet ? 'Sendet …' : 'Senden'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
