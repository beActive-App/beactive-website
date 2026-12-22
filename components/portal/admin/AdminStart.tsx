'use client'

// Startseite des Admin-Bereichs – wie der Admin-Reiter in der App
// (AdminDashboardView.swift): drei Wege, dazu die Zahl der offenen Meldungen.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePortal } from '../PortalProvider'
import { Meldung } from '../Bausteine'
import styles from '../Portal.module.css'
import { AdminNavi } from './AdminBausteine'

export default function AdminStart() {
  const { supabase } = usePortal()
  const [offen, setOffen] = useState<number | null>(null)
  // Die Zahl ließ sich nicht laden – das ist nicht dasselbe wie „0 offen“.
  const [offenFehler, setOffenFehler] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void supabase.rpc('admin_open_report_count').then(
      ({ data, error }) => {
        if (!aktuell) return
        if (error || typeof data !== 'number') setOffenFehler(true)
        else {
          setOffenFehler(false)
          setOffen(data)
        }
      },
      () => {
        if (aktuell) setOffenFehler(true)
      },
    )
    return () => {
      aktuell = false
    }
  }, [supabase])

  return (
    <div>
      <AdminNavi aktiv="/betriebe/admin" offeneMeldungen={offen ?? 0} />
      <h2 className="text-[24px]">Admin</h2>
      <p className="mb-0 mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-soft">
        Dieselben Werkzeuge wie im Admin-Reiter der App. Was du hier tust, wirkt sofort – in der App und auf der
        Website.
      </p>
      <div className={styles.karten}>
        <Link href="/betriebe/admin/nutzer" className={styles.karte}>
          <strong>Nutzer verwalten</strong>
          <span>Alle Konten ansehen, sperren und entsperren, Betriebe verifizieren, Redaktionskonten ausblenden.</span>
        </Link>
        <Link href="/betriebe/admin/termine" className={styles.karte}>
          <strong>Termine verwalten</strong>
          <span>Alle Termine sehen – auch private –, löschen, Teilnehmer entfernen und den Chat moderieren.</span>
        </Link>
        <Link href="/betriebe/admin/meldungen" className={styles.karte}>
          <strong>
            Meldungen
            {offen !== null && offen > 0 && <span className={styles.zaehler}>{offen} offen</span>}
          </strong>
          <span>Was Nutzer gemeldet haben: Termine, Profile und Nachrichten. Ansehen und als erledigt abhaken.</span>
        </Link>
      </div>
      {offenFehler && (
        <div className="mt-5">
          <Meldung art="fehler">
            Wie viele Meldungen offen sind, ließ sich gerade nicht laden. Sieh bitte direkt unter „Meldungen“ nach.
          </Meldung>
        </div>
      )}
      <p className="mb-0 mt-6 text-[14px] leading-relaxed text-ink-soft">
        Die Redaktionskonten öffnest du oben rechts über „Konto wechseln“.
      </p>
    </div>
  )
}
