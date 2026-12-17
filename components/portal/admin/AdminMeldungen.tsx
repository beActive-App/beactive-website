'use client'

// „Meldungen“ – wie AdminReportsView in der App: was Nutzer gemeldet haben,
// offen oder erledigt, mit dem Weg zum gemeldeten Termin oder Konto.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePortal } from '../PortalProvider'
import { Laedt, Meldung, cx } from '../Bausteine'
import styles from '../Portal.module.css'
import { AdminNavi } from './AdminBausteine'
import { datumZeit, erledigeMeldung, meldungsArt, type AdminMeldung } from '@/lib/portal/admin'

export default function AdminMeldungen() {
  const { supabase, session } = usePortal()
  const [erledigte, setErledigte] = useState(false)
  // `liste: null` heißt: Das Laden für diese Auswahl ist gescheitert. Der
  // Fehler hängt so an der Auswahl – wer umschaltet, lädt neu.
  const [geladen, setGeladen] = useState<{ fuer: boolean; liste: AdminMeldung[] | null } | null>(null)
  // Fehler beim Abhaken (das Laden hat seinen eigenen, siehe oben)
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void supabase.rpc('admin_list_reports', { p_resolved: erledigte }).then(({ data, error }) => {
      if (!aktuell) return
      setGeladen({ fuer: erledigte, liste: error ? null : Array.isArray(data) ? (data as AdminMeldung[]) : [] })
    })
    return () => {
      aktuell = false
    }
  }, [supabase, erledigte])

  const stand = geladen && geladen.fuer === erledigte ? geladen : null
  const liste = stand?.liste ?? null
  const ladeFehler = stand !== null && stand.liste === null
  const zeige = (erledigt: boolean) => {
    setFehler('')
    setErledigte(erledigt)
  }
  const offen = !erledigte && liste ? liste.length : 0

  const abhaken = async (m: AdminMeldung) => {
    if (!supabase || !session || laeuft) return
    setLaeuft(m.id)
    setFehler('')
    const ok = await erledigeMeldung(supabase, m.id, session.user.id)
    setLaeuft(null)
    if (ok) setGeladen((alt) => (alt?.liste ? { ...alt, liste: alt.liste.filter((x) => x.id !== m.id) } : alt))
    else setFehler('Das Abhaken hat nicht geklappt. Bitte versuch es noch einmal.')
  }

  return (
    <div>
      <AdminNavi aktiv="/betriebe/admin/meldungen" offeneMeldungen={offen} />
      <h2 className="text-[24px]">Meldungen</h2>
      <div className={cx(styles.auswahl, 'mt-5')}>
        <button type="button" className={styles.chip} aria-pressed={!erledigte} onClick={() => zeige(false)}>Offen</button>
        <button type="button" className={styles.chip} aria-pressed={erledigte} onClick={() => zeige(true)}>Erledigt</button>
      </div>
      {fehler && (
        <div className="mt-5">
          <Meldung art="fehler">{fehler}</Meldung>
        </div>
      )}
      {ladeFehler ? (
        <div className="mt-5">
          <Meldung art="fehler">
            Die Meldungen ließen sich gerade nicht laden. Schalte zwischen „Offen“ und „Erledigt“ um oder lad die
            Seite neu.
          </Meldung>
        </div>
      ) : liste === null ? (
        <Laedt />
      ) : liste.length === 0 ? (
        <p className={cx(styles.feldHinweis, 'mt-5')} role="status">
          {erledigte ? 'Noch keine erledigten Meldungen.' : 'Keine offenen Meldungen.'}
        </p>
      ) : (
        <ul className={cx(styles.liste, 'mt-5')}>
          {liste.map((m) => {
            const melder = m.reporter_name?.trim() || 'Unbekannt'
            const kontoart = m.reporter_account_type === 'business' ? 'Betrieb' : 'Privat'
            return (
              <li key={m.id} className={styles.eintrag}>
                <div>
                  <div className={styles.eintragZeit}>
                    {meldungsArt(m.target_type)} · {datumZeit(m.created_at)}
                  </div>
                  <div className={styles.eintragTitel}>{m.target_summary?.trim() || m.target_name?.trim() || m.event_title || 'Ohne Inhalt'}</div>
                  {m.target_name && m.target_summary && <div className={styles.eintragOrt}>Von: {m.target_name}</div>}
                  {m.event_title && m.target_type !== 'event' && <div className={styles.eintragOrt}>Im Termin: {m.event_title}</div>}
                  {m.reason && <div className={styles.eintragOrt}>Grund: {m.reason}</div>}
                  <div className={styles.eintragOrt}>
                    Gemeldet von{' '}
                    {m.reporter_id ? (
                      <Link href={`/betriebe/admin/nutzer?id=${m.reporter_id}`} className="text-accent underline underline-offset-4">
                        {melder}
                      </Link>
                    ) : (
                      melder
                    )}{' '}
                    ({kontoart})
                    {m.resolved_at && ` · erledigt am ${datumZeit(m.resolved_at)}`}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                    {m.event_id && (
                      <Link href={`/betriebe/admin/termine?id=${m.event_id}`} className={styles.textKnopf}>
                        Termin und Chat ansehen
                      </Link>
                    )}
                    {m.target_type === 'user' && m.target_id && (
                      <Link href={`/betriebe/admin/nutzer?id=${m.target_id}`} className={styles.textKnopf}>
                        Konto ansehen
                      </Link>
                    )}
                    {!m.resolved_at && (
                      <button type="button" className={styles.textKnopf} onClick={() => void abhaken(m)} disabled={laeuft !== null}>
                        {laeuft === m.id ? 'Einen Moment …' : 'Erledigt'}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
