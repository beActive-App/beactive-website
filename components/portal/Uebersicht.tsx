'use client'

// Startseite des Unternehmensbereichs: die eigenen bevorstehenden Termine
// und Angebote, dazu Hinweise, was im Profil noch fehlt.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Laedt, Meldung, cx } from './Bausteine'
import styles from './Portal.module.css'
import {
  TERMIN_SPALTEN,
  WIEDERHOLUNGEN,
  rabattText,
  zeitraumText,
  type Profil,
  type Termin,
} from '@/lib/portal/typen'

type Zusagen = Record<string, number>

export default function Uebersicht({ profil }: { profil: Profil }) {
  const { supabase } = usePortal()
  const [termine, setTermine] = useState<Termin[] | null>(null)
  const [zusagen, setZusagen] = useState<Zusagen>({})
  const [fehler, setFehler] = useState(false)
  // Die Termine sind da, die Zusage-Zahlen aber nicht: Dann steht dort
  // „–“ statt einer falschen 0.
  const [zusagenFehler, setZusagenFehler] = useState(false)
  // Zeitpunkt des Ladens – daran hängt, was als „läuft gerade“ oder „vorbei“ gilt.
  const [stand, setStand] = useState(0)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void (async () => {
      // Eigene Termine, die noch nicht länger als einen Tag vorbei sind –
      // dieselbe Abfrage wie „Meine Events“ in der App.
      const seit = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const { data, error } = await supabase
        .from('events')
        .select(TERMIN_SPALTEN)
        .eq('creator_id', profil.id)
        .is('deleted_at', null)
        .gt('ends_at', seit)
        .order('starts_at', { ascending: true })
        .limit(200)
      if (!aktuell) return
      if (error) {
        setFehler(true)
        return
      }
      const liste = (data ?? []) as unknown as Termin[]
      setTermine(liste)
      setStand(Date.now())

      // Wie viele zugesagt haben, zählt eine Datenbank-Funktion. Der Betrieb
      // selbst steht bei jedem eigenen Termin mit drin und wird abgezogen.
      const ids = liste.filter((t) => !t.is_auto_posted).map((t) => t.id)
      if (ids.length === 0) return
      const { data: zahlen, error: zahlenFehler } = await supabase.rpc('get_event_join_counts', { p_event_ids: ids })
      if (!aktuell) return
      if (zahlenFehler || !Array.isArray(zahlen)) {
        setZusagenFehler(true)
        return
      }
      setZusagenFehler(false)
      const z: Zusagen = {}
      for (const zeile of zahlen as Array<{ event_id: string; joined_count: number }>) {
        z[zeile.event_id] = Math.max(0, (zeile.joined_count ?? 0) - 1)
      }
      setZusagen(z)
    })()
    return () => {
      aktuell = false
    }
  }, [supabase, profil.id])

  const eigene = termine?.filter((t) => !t.is_auto_posted) ?? []
  const automatische = termine?.filter((t) => t.is_auto_posted).length ?? 0
  const jetzt = stand

  const offen: string[] = []
  if (!profil.avatar_url) offen.push('ein Logo')
  if (!profil.address) offen.push('eure Adresse')
  if (Object.keys(profil.opening_hours_json ?? {}).length === 0 && !profil.opening_hours) offen.push('eure Öffnungszeiten')

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap gap-3">
        <Link href="/betriebe/termin" className="btn">Termin anlegen</Link>
        <Link href="/betriebe/termin?art=angebot" className="btn-ghost">Angebot anlegen</Link>
      </div>

      {offen.length > 0 && (
        <Meldung>
          Im Profil fehlt noch {offen.join(' und ')}.{' '}
          <Link href="/betriebe/profil">Profil ergänzen</Link>
        </Meldung>
      )}
      {!profil.is_verified && (
        <p className="m-0 text-[14.5px] leading-relaxed text-ink-soft">
          Euer Konto ist noch nicht als Betrieb bestätigt. Termine und Angebote könnt ihr trotzdem schon einstellen –
          den Haken „Verifiziert“ vergeben wir, sobald wir kurz mit euch gesprochen haben. Schreibt uns dafür an{' '}
          <a className="text-accent underline underline-offset-4" href="mailto:partner@beactiveapp.de">partner@beactiveapp.de</a>.
        </p>
      )}

      <div>
        <h2 className="text-[24px]">Eure Termine und Angebote</h2>
        <div className="mt-5">
          {fehler ? (
            <Meldung art="fehler">Die Termine ließen sich gerade nicht laden. Bitte lad die Seite neu.</Meldung>
          ) : termine === null ? (
            <Laedt />
          ) : eigene.length === 0 ? (
            <div className="card p-7 sm:p-9">
              <p className="m-0 text-[18px] font-bold text-ink">Noch nichts eingestellt.</p>
              <p className="mb-0 mt-2 text-[15px] leading-relaxed text-ink-soft">
                Ein Quizabend, ein Schnupperkurs oder 20 % am Dienstagnachmittag: Was ihr hier anlegt, steht sofort in
                der App und auf der Startseite von beActive.
              </p>
            </div>
          ) : (
            <ul className={styles.liste}>
              {eigene.map((t) => {
                const laeuft = new Date(t.starts_at).getTime() <= jetzt && new Date(t.ends_at).getTime() > jetzt
                const vorbei = new Date(t.ends_at).getTime() <= jetzt
                const wiederholung = WIEDERHOLUNGEN.find((w) => w.key === t.recurrence_type)
                return (
                  <li key={t.id}>
                    <Link href={`/betriebe/termin?id=${t.id}`} className={styles.eintrag}>
                      <div>
                        <div className={styles.eintragZeit}>{zeitraumText(t.starts_at, t.ends_at)}</div>
                        <div className={styles.eintragTitel}>{t.title}</div>
                        {t.location_title && <div className={styles.eintragOrt}>{t.location_title}</div>}
                        <div className={styles.marken}>
                          {t.is_discounted && <span className={cx(styles.marke, styles.rabatt)}>{rabattText(t)}</span>}
                          {t.audience === 'followers' && <span className={styles.marke}>nur Follower</span>}
                          {t.audience === 'selected' && <span className={styles.marke}>nur Eingeladene</span>}
                          {laeuft && <span className={styles.marke}>läuft gerade</span>}
                          {vorbei && <span className={styles.marke}>vorbei</span>}
                          {t.recurrence_type !== 'none' && wiederholung && (
                            <span className={styles.marke}>↻ {wiederholung.label}</span>
                          )}
                          <span className={styles.marke}>
                            {t.max_participants === 0 ? 'ohne Platzlimit' : `${t.max_participants} Plätze`}
                          </span>
                        </div>
                      </div>
                      <div className={styles.eintragZahl}>
                        {zusagenFehler ? (
                          <>
                            <strong aria-hidden="true">–</strong>
                            <span>Zusagen unbekannt</span>
                          </>
                        ) : (
                          <>
                            <strong>{zusagen[t.id] ?? 0}</strong>
                            <span>{(zusagen[t.id] ?? 0) === 1 ? 'Zusage' : 'Zusagen'}</span>
                          </>
                        )}
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        {termine !== null && (
          <p className="mb-0 mt-5 text-[14px] leading-relaxed text-ink-soft">
            {automatische > 0
              ? `Dazu ${automatische === 1 ? 'kommt 1 automatischer Eintrag' : `kommen ${automatische} automatische Einträge`} aus euren Öffnungszeiten. `
              : profil.auto_post_during_hours
                ? 'Eure Öffnungszeiten erscheinen automatisch als Einträge. '
                : 'Eure Öffnungszeiten können automatisch als Einträge erscheinen („… hat geöffnet“). '}
            <Link href="/betriebe/automatik" className="text-accent underline underline-offset-4">
              Automatische Einträge einstellen
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
