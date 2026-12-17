'use client'

// Kleine Bausteine, die die Admin-Seiten teilen.

import Link from 'next/link'
import { cx } from '../Bausteine'
import styles from '../Portal.module.css'

const SEITEN = [
  { href: '/betriebe/admin', label: 'Übersicht' },
  { href: '/betriebe/admin/nutzer', label: 'Nutzer' },
  { href: '/betriebe/admin/termine', label: 'Termine' },
  { href: '/betriebe/admin/meldungen', label: 'Meldungen' },
] as const

/** Die zweite Zeile mit den Admin-Seiten; `aktiv` ist die Adresse der gezeigten Seite. */
export function AdminNavi({ aktiv, offeneMeldungen = 0 }: { aktiv: string; offeneMeldungen?: number }) {
  return (
    <nav className={styles.adminNavi} aria-label="Admin-Bereich">
      {SEITEN.map((s) => (
        <Link key={s.href} href={s.href} className={cx(aktiv === s.href && styles.aktiv)} aria-current={aktiv === s.href ? 'page' : undefined}>
          {s.label}
          {s.href === '/betriebe/admin/meldungen' && offeneMeldungen > 0 && (
            <span className={styles.zaehler} aria-label={`${offeneMeldungen} offen`}>{offeneMeldungen}</span>
          )}
        </Link>
      ))}
    </nav>
  )
}

/**
 * Rückfrage vor einem Schritt, der andere betrifft (sperren, löschen …).
 * Steht direkt unter dem Knopf, der sie ausgelöst hat – kein Fenster, das
 * sich über die Seite legt.
 */
export function Rueckfrage({
  titel,
  text,
  knopf,
  laeuft,
  onJa,
  onNein,
}: {
  titel: string
  text: string
  /** Beschriftung des Knopfs, der den Schritt ausführt */
  knopf: string
  laeuft: boolean
  onJa: () => void
  onNein: () => void
}) {
  return (
    <div className={styles.kontoFrage} role="group" aria-label={titel}>
      <p>
        <strong>{titel}</strong> {text}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={onJa} disabled={laeuft}>
          {laeuft ? 'Einen Moment …' : knopf}
        </button>
        <button type="button" className="btn-ghost" onClick={onNein} disabled={laeuft}>
          Abbrechen
        </button>
      </div>
    </div>
  )
}

export function Marken({ marken }: { marken: string[] }) {
  if (marken.length === 0) return null
  return (
    <div className={styles.marken}>
      {marken.map((m) => (
        <span key={m} className={cx(styles.marke, (m === 'Gesperrt' || m === 'Gelöscht') && styles.rabatt)}>
          {m}
        </span>
      ))}
    </div>
  )
}
