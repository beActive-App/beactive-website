'use client'

// Adresse suchen und auswählen. Gespeichert wird immer ein ausgewählter
// Vorschlag (mit Koordinaten), nie frei getippter Text – sonst wüsste die
// App nicht, wo der Punkt auf der Karte hingehört.

import { useEffect, useRef, useState } from 'react'
import { sucheOrte, type Ort } from '@/lib/portal/ortssuche'
import styles from './Portal.module.css'

export default function OrtFeld({
  id,
  gewaehlt,
  onWahl,
  onAendern,
  platzhalter,
  fehler,
  ohneHausnummer = false,
}: {
  id: string
  /** Die Zeile, die als gewählt angezeigt wird – leer heißt: Suche zeigen */
  gewaehlt: string
  onWahl: (ort: Ort) => void
  onAendern: () => void
  platzhalter?: string
  fehler?: boolean
  /** true (Termine): auch benannte Orte ohne Hausnummer, z. B. „Marktplatz“ */
  ohneHausnummer?: boolean
}) {
  const [text, setText] = useState('')
  const [ergebnis, setErgebnis] = useState<{ fuer: string; orte: Ort[] } | null>(null)
  const abbruch = useRef<AbortController | null>(null)

  // Erst suchen, wenn kurz nichts mehr getippt wurde – nicht bei jedem
  // Buchstaben eine Anfrage.
  useEffect(() => {
    const q = text.trim()
    if (q.length < 3) return
    const t = window.setTimeout(async () => {
      abbruch.current?.abort()
      const steuerung = new AbortController()
      abbruch.current = steuerung
      const orte = await sucheOrte(q, steuerung.signal, ohneHausnummer)
      if (!steuerung.signal.aborted) setErgebnis({ fuer: q, orte })
    }, 300)
    return () => window.clearTimeout(t)
  }, [text, ohneHausnummer])

  if (gewaehlt) {
    return (
      <div className={styles.ortGewaehlt}>
        <span>{gewaehlt}</span>
        <button
          type="button"
          className={styles.textKnopf}
          onClick={() => {
            setText('')
            setErgebnis(null)
            onAendern()
          }}
        >
          Ändern
        </button>
      </div>
    )
  }

  const q = text.trim()
  const passend = ergebnis && ergebnis.fuer === q ? ergebnis.orte : null

  return (
    <div className={styles.ortBox}>
      <input
        id={id}
        className={`field ${fehler ? 'field-error' : ''}`}
        placeholder={platzhalter ?? (ohneHausnummer ? 'Adresse oder Ort, z. B. Marktplatz' : 'Straße, Hausnummer, Ort')}
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        // Enter soll nur suchen – nicht das Formular drumherum absenden.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
        aria-invalid={fehler || undefined}
        aria-describedby={fehler ? `${id}-fehler` : undefined}
      />
      {q.length >= 3 && passend && (
        <ul className={styles.vorschlaege}>
          {passend.length === 0 && (
            <li className="px-3 py-2 text-[14px] text-ink-soft">
              {ohneHausnummer
                ? 'Nichts gefunden. Probier es mit Straße, Hausnummer und Ort – oder dem Namen des Platzes und der Stadt.'
                : 'Keine Adresse gefunden. Probier es mit Straße, Hausnummer und Ort.'}
            </li>
          )}
          {passend.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onWahl(o)}>
                {o.titel}
                <small>{o.zusatz}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
