'use client'

// Konto-Schnellwechsel, wie in der App (dort: AccountSwitcherSheet.swift).
// `KontoWechsler` ist der Knopf im Kopf des Unternehmensbereichs mit der
// aufklappenden Liste; `KontenListe` ist die Liste selbst und steht auch auf
// der Konto-Seite. Die Logik dahinter (Tresor, Wechsel) sitzt im
// PortalProvider und in lib/portal/tresor.ts.

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Bild, Meldung, cx } from './Bausteine'
import styles from './Portal.module.css'
import { kontoName, type GemerktesKonto } from '@/lib/portal/tresor'

export const KONTO_HINZUFUEGEN = '/betriebe/konto/hinzufuegen'

/** Logo des Betriebs; darunter der Anfangsbuchstabe, solange (oder falls) kein Bild kommt. */
export function KontoLogo({ konto }: { konto: GemerktesKonto }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      <span>{kontoName(konto).charAt(0).toUpperCase()}</span>
      {konto.logo && <Bild adresse={konto.logo} alt="" />}
    </span>
  )
}

/**
 * Die gemerkten Konten: das aktive oben, darunter die anderen zum Antippen.
 * `nachWechsel` läuft nach einem geglückten Wechsel (z. B. Liste schließen).
 */
export function KontenListe({ nachWechsel }: { nachWechsel?: () => void }) {
  const router = useRouter()
  const { session, konten, wechsleKonto, wechselt, meldetAb, entferneKonto, andereUngelesen, ladeAndereUngelesen } = usePortal()
  const [fehler, setFehler] = useState('')
  // Konto, bei dem gerade „Entfernen?“ gefragt wird
  const [frage, setFrage] = useState<string | null>(null)
  const [entfernt, setEntfernt] = useState(false)

  const ich = session?.user.id ?? null
  const aktives = konten.find((k) => k.userId === ich)
  const andere = konten.filter((k) => k.userId !== ich)

  // Beim Anzeigen nachsehen, wie viel in den anderen Konten ungelesen ist.
  useEffect(() => {
    const t = window.setTimeout(() => void ladeAndereUngelesen(), 0)
    return () => window.clearTimeout(t)
  }, [ladeAndereUngelesen])

  const wechseln = async (k: GemerktesKonto) => {
    if (wechselt || meldetAb) return
    setFehler('')
    setFrage(null)
    const text = await wechsleKonto(k.userId)
    if (text) {
      setFehler(text)
      return
    }
    nachWechsel?.()
    // Termine, Nachrichten und Formulare gehören zum alten Konto – das neue
    // startet auf der Übersicht.
    router.push('/betriebe')
  }

  const entfernen = async (k: GemerktesKonto) => {
    if (entfernt) return
    setEntfernt(true)
    await entferneKonto(k.userId)
    setEntfernt(false)
    setFrage(null)
  }

  return (
    <div>
      {fehler && <Meldung art="fehler">{fehler}</Meldung>}
      <ul className={styles.kontenListe}>
        {aktives && (
          <li className={styles.kontoZeile}>
            <KontoLogo konto={aktives} />
            <span className={styles.kontoText}>
              <strong>{kontoName(aktives)}</strong>
              <span>Aktives Konto</span>
            </span>
          </li>
        )}
        {andere.map((k) => {
          const zahl = andereUngelesen[k.userId] ?? 0
          const name = kontoName(k)
          return (
            <li key={k.userId}>
              <div className={styles.kontoZeile}>
                <button type="button" className={styles.kontoWahl} onClick={() => void wechseln(k)} disabled={wechselt || meldetAb}>
                  <KontoLogo konto={k} />
                  <span className={styles.kontoText}>
                    <strong>{name}</strong>
                    {/* Die E-Mail nur, wenn sie nicht schon als Name dasteht. */}
                    {k.name.trim() && k.email && <span>{k.email}</span>}
                  </span>
                  {zahl > 0 && <span className={styles.zaehler}>{zahl > 99 ? '99+' : zahl} ungelesen</span>}
                </button>
                <button
                  type="button"
                  className={styles.kontoWeg}
                  aria-label={`${name} aus diesem Browser entfernen`}
                  aria-expanded={frage === k.userId}
                  onClick={() => setFrage(frage === k.userId ? null : k.userId)}
                >
                  Entfernen
                </button>
              </div>
              {frage === k.userId && (
                <div className={styles.kontoFrage} role="group" aria-label={`„${name}“ entfernen?`}>
                  <p>
                    <strong>„{name}“ entfernen?</strong> Das Konto wird nur in diesem Browser abgemeldet. Es bleibt
                    bestehen, und du kannst es jederzeit wieder hinzufügen.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-ghost" onClick={() => void entfernen(k)} disabled={entfernt}>
                      {entfernt ? 'Wird entfernt …' : 'Entfernen'}
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => setFrage(null)}>Abbrechen</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {wechselt && <p className={styles.feldHinweis} role="status">Wechselt das Konto …</p>}
    </div>
  )
}

/** Knopf im Kopf des Unternehmensbereichs; klappt die Konten-Liste auf. */
export default function KontoWechsler() {
  const { session, konten, andereUngelesen } = usePortal()
  const [offen, setOffen] = useState(false)
  const rahmen = useRef<HTMLDivElement>(null)
  const knopf = useRef<HTMLButtonElement>(null)
  const listenId = useId()

  const ich = session?.user.id ?? null
  const andere = konten.filter((k) => k.userId !== ich)
  const summe = andere.reduce((s, k) => s + (andereUngelesen[k.userId] ?? 0), 0)

  // Offene Liste: Escape und ein Klick daneben schließen sie.
  useEffect(() => {
    if (!offen) return
    const beiTaste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOffen(false)
      knopf.current?.focus()
    }
    const beiKlick = (e: PointerEvent) => {
      if (rahmen.current && !rahmen.current.contains(e.target as Node)) setOffen(false)
    }
    document.addEventListener('keydown', beiTaste)
    document.addEventListener('pointerdown', beiKlick)
    return () => {
      document.removeEventListener('keydown', beiTaste)
      document.removeEventListener('pointerdown', beiKlick)
    }
  }, [offen])

  // Noch kein zweites Konto: Der Knopf führt direkt zum Hinzufügen.
  if (andere.length === 0) {
    return (
      <Link href={KONTO_HINZUFUEGEN} className={styles.kontoKnopf}>
        <span aria-hidden="true">+</span> Weiteres Konto hinzufügen
      </Link>
    )
  }

  return (
    <div className={styles.kontoRahmen} ref={rahmen}>
      <button
        type="button"
        ref={knopf}
        className={styles.kontoKnopf}
        aria-expanded={offen}
        aria-controls={listenId}
        onClick={() => setOffen(!offen)}
      >
        Konto wechseln · {andere.length === 1 ? '1 weiteres' : `${andere.length} weitere`}
        {summe > 0 && (
          <span className={styles.zaehler} aria-label={`${summe} ungelesen in anderen Konten`}>{summe > 99 ? '99+' : summe}</span>
        )}
        <span aria-hidden="true" className={cx(styles.kontoPfeil, offen && styles.kontoPfeilOffen)}>▾</span>
      </button>
      {offen && (
        <div className={styles.kontoKarte} id={listenId} role="group" aria-label="Deine Konten">
          <h2>Deine Konten</h2>
          <KontenListe nachWechsel={() => setOffen(false)} />
          <Link href={KONTO_HINZUFUEGEN} className={styles.kontoPlus} onClick={() => setOffen(false)}>
            <span aria-hidden="true">+</span> Konto hinzufügen
          </Link>
          <p className={styles.feldHinweis}>Die Konten bleiben in diesem Browser angemeldet.</p>
        </div>
      )}
    </div>
  )
}
