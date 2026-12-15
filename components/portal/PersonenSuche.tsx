'use client'

// Personen suchen und anklicken – gebraucht an zwei Stellen: bei Terminen
// „für bestimmte Personen“ und beim Start einer neuen Unterhaltung.
//
// Gesucht wird mit derselben Datenbank-Funktion wie in der App
// (`search_profiles`). Sie liefert nur, was das angemeldete Konto sehen darf,
// und lässt gesperrte und blockierte Profile weg.

import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Bild } from './Bausteine'
import styles from './Portal.module.css'
import type { Person } from '@/lib/portal/typen'

type Filter = 'follower' | 'all'

type Zeile = { profile_id: string; full_name: string | null; city: string | null; avatar_url: string | null }

export function Avatar({ person }: { person: Pick<Person, 'name' | 'avatar'> }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      {person.avatar ? <Bild adresse={person.avatar} alt="" /> : (person.name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

export default function PersonenSuche({
  id,
  markiert,
  onKlick,
  mitAllen = false,
  gesperrt = false,
}: {
  id: string
  /** Konten, die schon gewählt sind (bekommen einen Haken) */
  markiert: string[]
  onKlick: (person: Person) => void
  /** true: Neben „Follower“ lässt sich auch unter allen Mitgliedern suchen */
  mitAllen?: boolean
  gesperrt?: boolean
}) {
  const { supabase } = usePortal()
  const [text, setText] = useState('')
  const [filter, setFilter] = useState<Filter>('follower')
  const [ergebnis, setErgebnis] = useState<{ fuer: string; personen: Person[]; fehler: boolean } | null>(null)

  const q = text.trim()
  // Follower zeigt die Liste auch ohne Suchwort. Unter allen Mitgliedern
  // wird erst ab zwei Buchstaben gesucht – sonst käme einfach das Alphabet.
  const sucht = filter === 'follower' || q.length >= 2
  const schluessel = `${filter}|${q}`

  useEffect(() => {
    if (!supabase || !sucht) return
    let aktuell = true
    const t = window.setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_profiles', { p_query: q, p_filter: filter })
      if (!aktuell) return
      const personen = ((data ?? []) as Zeile[]).map((z) => ({
        id: z.profile_id,
        name: z.full_name?.trim() || 'Mitglied',
        stadt: z.city?.trim() ?? '',
        avatar: z.avatar_url ?? '',
      }))
      setErgebnis({ fuer: `${filter}|${q}`, personen, fehler: Boolean(error) })
    }, 300)
    return () => {
      aktuell = false
      window.clearTimeout(t)
    }
  }, [supabase, sucht, q, filter])

  const passend = ergebnis && ergebnis.fuer === schluessel ? ergebnis : null

  return (
    <div>
      <input
        id={id}
        className="field"
        type="search"
        placeholder={filter === 'follower' ? 'Follower suchen' : 'Name oder Stadt'}
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        // Das Feld steht oft in einem größeren Formular (Termin). Enter soll
        // hier nur suchen – nicht das ganze Formular absenden.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
        disabled={gesperrt}
      />
      {mitAllen && (
        <div className={`${styles.auswahl} mt-3`} role="group" aria-label="Wo suchen?">
          <button type="button" className={styles.chip} aria-pressed={filter === 'follower'} onClick={() => setFilter('follower')}>
            Eure Follower
          </button>
          <button type="button" className={styles.chip} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            Alle Mitglieder
          </button>
        </div>
      )}

      {!sucht && <p className={styles.feldHinweis}>Tipp mindestens zwei Buchstaben.</p>}
      {sucht && !passend && <p className={styles.feldHinweis} role="status">Sucht …</p>}
      {sucht && passend?.fehler && <p className={styles.feldFehler} role="alert">Die Suche hat gerade nicht geklappt.</p>}
      {sucht && passend && !passend.fehler && passend.personen.length === 0 && (
        <p className={styles.feldHinweis}>
          {filter === 'follower' && !q ? 'Euch folgt in der App noch niemand.' : 'Niemand gefunden.'}
        </p>
      )}
      {sucht && passend && passend.personen.length > 0 && (
        <ul className={styles.personen}>
          {passend.personen.map((p) => {
            const an = markiert.includes(p.id)
            return (
              <li key={p.id}>
                <button type="button" className={styles.person} aria-pressed={an} onClick={() => onKlick(p)} disabled={gesperrt}>
                  <Avatar person={p} />
                  <span className={styles.personName}>
                    {p.name}
                    {p.stadt && <small>{p.stadt}</small>}
                  </span>
                  {an && <span className={styles.personHaken} aria-hidden="true">✓</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
