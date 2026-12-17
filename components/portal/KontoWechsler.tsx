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
import type { Redaktionskonto } from '@/lib/portal/konten'

export const KONTO_HINZUFUEGEN = '/betriebe/konto/hinzufuegen'

/** Logo des Betriebs; darunter der Anfangsbuchstabe, solange (oder falls) kein Bild kommt. */
export function KontoLogo({ konto }: { konto: Pick<GemerktesKonto, 'name' | 'email' | 'logo'> }) {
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
  // Geöffnete Redaktionskonten stehen in ihrer eigenen Liste (RedaktionsListe).
  const andere = konten.filter((k) => k.userId !== ich && !k.vonAdmin)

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
              <span>{aktives.vonAdmin ? 'Aktives Konto · Redaktionskonto' : 'Aktives Konto'}</span>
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
                {/* Den Admin entfernt man nicht, während man in einem seiner Redaktionskonten ist. */}
                {aktives?.vonAdmin !== k.userId && (
                  <button
                    type="button"
                    className={styles.kontoWeg}
                    aria-label={`${name} aus diesem Browser entfernen`}
                    aria-expanded={frage === k.userId}
                    onClick={() => setFrage(frage === k.userId ? null : k.userId)}
                  >
                    Entfernen
                  </button>
                )}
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

/** Ein Redaktionskonto ohne Namen soll die Liste nicht zum Absturz bringen. */
function redaktionsName(k: Redaktionskonto): string {
  return k.full_name?.trim() || 'Redaktionskonto'
}

/**
 * Die Redaktionskonten (beActive 2, 3, …): Nur da, solange ein Admin-Konto
 * in diesem Browser angemeldet ist. Der Admin öffnet sie ohne Passwort –
 * der Server stellt ihm die Anmeldung aus und protokolliert den Zugriff.
 */
export function RedaktionsListe({ nachWechsel }: { nachWechsel?: () => void }) {
  const router = useRouter()
  const { session, konten, wechselt, meldetAb, ladeRedaktionskonten, oeffneRedaktionskonto } = usePortal()
  const [liste, setListe] = useState<Redaktionskonto[] | null>(null)
  const [ladeFehler, setLadeFehler] = useState(false)
  const [fehler, setFehler] = useState('')
  const [suche, setSuche] = useState('')
  const [oeffnet, setOeffnet] = useState<string | null>(null)
  const suchId = useId()

  const ich = session?.user.id ?? null
  const hatAdmin = konten.some((k) => k.admin)

  useEffect(() => {
    if (!hatAdmin) return
    let aktuell = true
    void ladeRedaktionskonten().then((daten) => {
      if (!aktuell) return
      // Bei Erfolg auch einen früheren Fehler wegnehmen – sonst bliebe er stehen.
      setLadeFehler(!daten)
      if (daten) setListe(daten)
    })
    return () => {
      aktuell = false
    }
  }, [hatAdmin, ladeRedaktionskonten])

  if (!hatAdmin) return null

  const oeffnen = async (k: Redaktionskonto) => {
    if (wechselt || meldetAb || oeffnet) return
    setFehler('')
    setOeffnet(k.id)
    const text = await oeffneRedaktionskonto(k)
    setOeffnet(null)
    if (text) {
      setFehler(text)
      return
    }
    nachWechsel?.()
    router.push('/betriebe')
  }

  const wort = suche.trim().toLowerCase()
  const treffer = (liste ?? []).filter(
    (k) => !wort || redaktionsName(k).toLowerCase().includes(wort) || (k.curated_for ?? '').toLowerCase().includes(wort),
  )

  return (
    <div className={styles.redaktion}>
      <h3>Redaktionskonten</h3>
      {fehler && <Meldung art="fehler">{fehler}</Meldung>}
      {ladeFehler ? (
        <p className={styles.feldHinweis}>Die Redaktionskonten ließen sich gerade nicht laden.</p>
      ) : liste === null ? (
        <p className={styles.feldHinweis}>Lädt …</p>
      ) : (
        <>
          {liste.length > 6 && (
            <>
              <label htmlFor={suchId} className={styles.unsichtbar}>Redaktionskonto suchen</label>
              <input
                id={suchId}
                type="search"
                className="field"
                placeholder="Suchen, z. B. Zimmertheater"
                value={suche}
                onChange={(e) => setSuche(e.target.value)}
              />
            </>
          )}
          <ul className={cx(styles.kontenListe, styles.redaktionListe)}>
            {treffer.map((k) => (
              <li key={k.id}>
                {k.id === ich ? (
                  <div className={styles.kontoZeile}>
                    <KontoLogo konto={{ name: redaktionsName(k), email: '', logo: k.avatar_url ?? '' }} />
                    <span className={styles.kontoText}>
                      <strong>{redaktionsName(k)}</strong>
                      <span>Aktives Konto</span>
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={styles.kontoWahl}
                    style={{ width: '100%' }}
                    onClick={() => void oeffnen(k)}
                    disabled={wechselt || meldetAb || oeffnet !== null}
                  >
                    <KontoLogo konto={{ name: redaktionsName(k), email: '', logo: k.avatar_url ?? '' }} />
                    <span className={styles.kontoText}>
                      <strong>{redaktionsName(k)}</strong>
                      <span>
                        {oeffnet === k.id
                          ? 'Wird geöffnet …'
                          : `${k.curated_for?.trim() || 'Redaktionskonto'}${k.is_disabled ? ' · ausgeblendet' : ''}`}
                      </span>
                    </span>
                    {k.unread_count > 0 && (
                      <span className={styles.zaehler}>{k.unread_count > 99 ? '99+' : k.unread_count} neu</span>
                    )}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {treffer.length === 0 && <p className={styles.feldHinweis}>Kein Redaktionskonto gefunden.</p>}
        </>
      )}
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
  const andere = konten.filter((k) => k.userId !== ich && !k.vonAdmin)
  // Mit einem Admin-Konto im Browser gibt es immer etwas zu wechseln: die Redaktionskonten.
  const hatAdmin = konten.some((k) => k.admin)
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
  if (andere.length === 0 && !hatAdmin) {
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
        Konto wechseln{andere.length > 0 && ` · ${andere.length === 1 ? '1 weiteres' : `${andere.length} weitere`}`}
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
          <RedaktionsListe nachWechsel={() => setOffen(false)} />
          <p className={styles.feldHinweis}>Die Konten bleiben in diesem Browser angemeldet.</p>
        </div>
      )}
    </div>
  )
}
