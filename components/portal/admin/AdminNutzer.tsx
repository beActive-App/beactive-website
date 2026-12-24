'use client'

// „Nutzer verwalten“ – wie AdminUsersView und AdminUserDetailView in der
// App. Ohne ?id= die Liste aller Konten, mit ?id= ein einzelnes Konto mit
// seinen Meldungen und den Schritten Sperren, Verifizieren, Deaktivieren.

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { usePortal } from '../PortalProvider'
import { Bild, Laedt, Meldung, cx } from '../Bausteine'
import styles from '../Portal.module.css'
import { AdminNavi, Marken, Rueckfrage } from './AdminBausteine'
import {
  NUTZER_SPALTEN,
  PROFIL_ADMIN_SPALTEN,
  datum,
  ladeAlle,
  datumZeit,
  entsperreNutzer,
  meldungsArt,
  nutzerMarken,
  nutzerName,
  setzeDeaktiviert,
  setzeVerifiziert,
  sperreNutzer,
  type AdminNutzer,
  type AdminProfil,
  type NutzerMeldung,
} from '@/lib/portal/admin'

const SEITE = '/betriebe/admin/nutzer'

export default function AdminNutzerSeite() {
  const id = useSearchParams().get('id') ?? ''
  return (
    <div>
      <AdminNavi aktiv={SEITE} />
      {id ? <NutzerDetail key={id} id={id} /> : <NutzerListe />}
    </div>
  )
}

// ── Liste ─────────────────────────────────────────────────────────────

const FILTER = [
  { key: 'alle', label: 'Alle' },
  { key: 'betriebe', label: 'Betriebe' },
  { key: 'privat', label: 'Privat' },
  { key: 'redaktion', label: 'Redaktion' },
  { key: 'gemeldet', label: 'Gemeldet' },
  { key: 'gesperrt', label: 'Gesperrt' },
] as const
type Filter = (typeof FILTER)[number]['key']

function NutzerListe() {
  const { supabase } = usePortal()
  const [nutzer, setNutzer] = useState<AdminNutzer[] | null>(null)
  const [meldungen, setMeldungen] = useState<Record<string, number>>({})
  // Die Konten sind da, die Zahl der Meldungen aber nicht: Dann darf der
  // Filter „Gemeldet“ nicht einfach „kein Konto“ zeigen.
  const [meldungenFehler, setMeldungenFehler] = useState(false)
  const [fehler, setFehler] = useState(false)
  const [suche, setSuche] = useState('')
  const [filter, setFilter] = useState<Filter>('alle')
  const [anzahl, setAnzahl] = useState(50)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void (async () => {
      // Als Admin gibt die Datenbank alle Profile heraus – auch gesperrte
      // und gelöschte. Für alle anderen wäre diese Liste fast leer.
      const liste = await ladeAlle<AdminNutzer>((von, bis) =>
        supabase
          .from('profiles')
          .select(NUTZER_SPALTEN, { count: 'exact' })
          .order('full_name', { ascending: true })
          .order('id')
          .range(von, bis),
      )
      if (!aktuell) return
      if (!liste) {
        setFehler(true)
        return
      }
      setNutzer(liste)
      const { data: zahlen, error: zahlenFehler } = await supabase.rpc('admin_user_report_counts')
      if (!aktuell) return
      if (zahlenFehler || !Array.isArray(zahlen)) {
        setMeldungenFehler(true)
        return
      }
      setMeldungenFehler(false)
      const z: Record<string, number> = {}
      for (const zeile of zahlen as Array<{ user_id: string; report_count: number }>) z[zeile.user_id] = Number(zeile.report_count)
      setMeldungen(z)
    })()
    return () => {
      aktuell = false
    }
  }, [supabase])

  if (fehler) return <Meldung art="fehler">Die Nutzer ließen sich gerade nicht laden. Bitte lad die Seite neu.</Meldung>
  if (nutzer === null) return <Laedt />

  const wort = suche.trim().toLowerCase()
  const treffer = nutzer.filter((n) => {
    if (filter === 'betriebe' && (n.account_type !== 'business' || n.is_curated)) return false
    if (filter === 'privat' && n.account_type === 'business') return false
    if (filter === 'redaktion' && !n.is_curated) return false
    if (filter === 'gemeldet' && !(meldungen[n.id] > 0)) return false
    if (filter === 'gesperrt' && !n.banned_at) return false
    if (!wort) return true
    return [n.full_name, n.email, n.city, n.curated_for].some((t) => (t ?? '').toLowerCase().includes(wort))
  })
  const gezeigt = treffer.slice(0, anzahl)

  return (
    <div>
      <h2 className="text-[24px]">Nutzer verwalten</h2>
      <div className="mt-5 flex flex-col gap-3">
        <label htmlFor="nutzer-suche" className={styles.unsichtbar}>Nutzer suchen</label>
        <input
          id="nutzer-suche"
          type="search"
          className="field"
          placeholder="Name, E-Mail-Adresse oder Stadt"
          value={suche}
          onChange={(e) => {
            setSuche(e.target.value)
            setAnzahl(50)
          }}
        />
        <div className={styles.auswahl}>
          {FILTER.map((f) => (
            <button
              key={f.key}
              type="button"
              className={styles.chip}
              aria-pressed={filter === f.key}
              onClick={() => {
                setFilter(f.key)
                setAnzahl(50)
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {meldungenFehler && (
        <div className="mt-4">
          <Meldung art="fehler">
            Die Meldungen ließen sich gerade nicht laden. Deshalb fehlen die Zahlen an den Konten, und der Filter
            „Gemeldet“ zeigt nichts. Bitte lad die Seite neu.
          </Meldung>
        </div>
      )}
      <p className={styles.feldHinweis} role="status">
        {treffer.length === nutzer.length ? `${nutzer.length} Konten` : `${treffer.length} von ${nutzer.length} Konten`}
      </p>
      <ul className={cx(styles.liste, 'mt-4')}>
        {gezeigt.map((n) => {
          const zahl = meldungen[n.id] ?? 0
          return (
            <li key={n.id}>
              <Link href={`${SEITE}?id=${n.id}`} className={styles.eintrag}>
                <div>
                  <div className={styles.eintragTitel}>{nutzerName(n)}</div>
                  <div className={styles.eintragOrt}>
                    {/* Ohne Namen steht die E-Mail-Adresse schon als Titel da. */}
                    {[n.full_name?.trim() ? n.email : null, n.city].filter(Boolean).join(' · ') || 'Keine weiteren Angaben'}
                  </div>
                  <Marken marken={nutzerMarken(n)} />
                </div>
                {zahl > 0 && (
                  <div className={styles.eintragZahl}>
                    <strong>{zahl}</strong>
                    <span>{zahl === 1 ? 'Meldung' : 'Meldungen'}</span>
                  </div>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
      {treffer.length === 0 && (
        <p className={styles.feldHinweis}>
          {filter === 'gemeldet' && meldungenFehler
            ? 'Welche Konten gemeldet wurden, ließ sich nicht laden.'
            : 'Kein Konto gefunden.'}
        </p>
      )}
      {treffer.length > anzahl && (
        <button type="button" className="btn-ghost mt-5" onClick={() => setAnzahl(anzahl + 50)}>
          Weitere anzeigen
        </button>
      )}
    </div>
  )
}

// ── Ein Konto ─────────────────────────────────────────────────────────

type Schritt = 'sperren' | 'entsperren' | 'verifizieren' | 'entverifizieren' | 'deaktivieren' | 'aktivieren'

function NutzerDetail({ id }: { id: string }) {
  const { supabase, session } = usePortal()
  const [geladen, setGeladen] = useState<{ profil: AdminProfil | null; fehler: boolean } | null>(null)
  const [meldungen, setMeldungen] = useState<NutzerMeldung[] | null>(null)
  const [meldungenFehler, setMeldungenFehler] = useState(false)
  const [frage, setFrage] = useState<Schritt | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [hinweis, setHinweis] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  // Zählt hoch, wenn nach einem Schritt neu geladen werden soll.
  const [runde, setRunde] = useState(0)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void (async () => {
      // Ohne Filter auf „gelöscht“: Gerade gesperrte und gelöschte Konten
      // will der Admin sehen.
      const { data, error } = await supabase.from('profiles').select(PROFIL_ADMIN_SPALTEN).eq('id', id).maybeSingle()
      if (!aktuell) return
      setGeladen({ profil: (data as unknown as AdminProfil | null) ?? null, fehler: Boolean(error) })
      const { data: liste, error: listeFehler } = await supabase.rpc('admin_list_reports_for_user', { p_user_id: id })
      if (!aktuell) return
      if (listeFehler || !Array.isArray(liste)) setMeldungenFehler(true)
      else {
        setMeldungenFehler(false)
        setMeldungen(liste as NutzerMeldung[])
      }
    })()
    return () => {
      aktuell = false
    }
  }, [supabase, id, runde])

  const zurueck = (
    <p className="m-0 mb-5">
      <Link href={SEITE} className="text-accent underline underline-offset-4">← Alle Nutzer</Link>
    </p>
  )

  if (!geladen) return <Laedt />
  if (geladen.fehler || !geladen.profil) {
    return (
      <div>
        {zurueck}
        <Meldung art="fehler">
          {geladen.fehler ? 'Das Konto ließ sich gerade nicht laden.' : 'Dieses Konto gibt es nicht.'}
        </Meldung>
      </div>
    )
  }

  const p = geladen.profil
  const name = nutzerName(p)
  const ich = p.id === session?.user.id
  // Admins (und damit auch man selbst) lassen sich hier nicht sperren oder
  // verändern – wie in der App.
  const geschuetzt = p.is_admin || ich

  const SCHRITTE: Record<Schritt, { titel: string; text: string; knopf: string; ok: string; tun: () => Promise<boolean> }> = {
    sperren: {
      titel: `„${name}“ sperren?`,
      text: 'Das Konto kann sich nicht mehr anmelden, sein Profil und alle seine Termine verschwinden. Das lässt sich mit „Entsperren“ zurücknehmen.',
      knopf: 'Sperren',
      ok: 'Das Konto ist gesperrt.',
      tun: () => sperreNutzer(supabase!, p.id),
    },
    entsperren: {
      titel: `„${name}“ entsperren?`,
      text: 'Das Konto und die Termine, die mit der Sperre verschwunden sind, sind wieder da.',
      knopf: 'Entsperren',
      ok: 'Das Konto ist entsperrt.',
      tun: () => entsperreNutzer(supabase!, p.id),
    },
    verifizieren: {
      titel: `„${name}“ verifizieren?`,
      text: 'Das Profil bekommt das Häkchen „Verifiziert“.',
      knopf: 'Verifizieren',
      ok: 'Das Konto ist verifiziert.',
      tun: () => setzeVerifiziert(supabase!, p.id, true),
    },
    entverifizieren: {
      titel: 'Verifizierung entfernen?',
      text: `„${name}“ verliert das Häkchen „Verifiziert“.`,
      knopf: 'Verifizierung entfernen',
      ok: 'Die Verifizierung ist entfernt.',
      tun: () => setzeVerifiziert(supabase!, p.id, false),
    },
    deaktivieren: {
      titel: `„${name}“ deaktivieren?`,
      text: 'Das Redaktionskonto und alle seine Termine werden ausgeblendet, bis du es wieder aktivierst.',
      knopf: 'Deaktivieren',
      ok: 'Das Konto ist deaktiviert.',
      tun: () => setzeDeaktiviert(supabase!, p.id, true),
    },
    aktivieren: {
      titel: `„${name}“ aktivieren?`,
      text: 'Das Redaktionskonto und seine Termine sind wieder sichtbar.',
      knopf: 'Aktivieren',
      ok: 'Das Konto ist wieder aktiv.',
      tun: () => setzeDeaktiviert(supabase!, p.id, false),
    },
  }

  const ausfuehren = async () => {
    if (!frage || !supabase || laeuft) return
    const schritt = SCHRITTE[frage]
    setLaeuft(true)
    setHinweis(null)
    const ok = await schritt.tun()
    setLaeuft(false)
    setFrage(null)
    setHinweis(ok ? { art: 'ok', text: schritt.ok } : { art: 'fehler', text: 'Das hat nicht geklappt. Bitte versuch es noch einmal.' })
    if (ok) setRunde((r) => r + 1)
  }

  const knopf = (schritt: Schritt, text: string) => (
    <button type="button" className="btn-ghost" aria-expanded={frage === schritt} onClick={() => setFrage(frage === schritt ? null : schritt)}>
      {text}
    </button>
  )

  const angaben: Array<[string, string | null | undefined]> = [
    ['E-Mail-Adresse', p.email],
    ['Kontoart', p.account_type === 'business' ? 'Betrieb' : 'Privat'],
    ['Stadt', p.city],
    ['Adresse', [p.address, [p.postal_code, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
    ['Registriert', datum(p.created_at)],
    ['Gesperrt am', p.banned_at ? datumZeit(p.banned_at) : null],
    ['Gelöscht am', !p.banned_at && p.deleted_at ? datumZeit(p.deleted_at) : null],
    ['Redaktionskonto für', p.is_curated ? p.curated_for || '–' : null],
    ['Website', p.website],
    ['Instagram', p.instagram_handle],
    ['Öffnungszeiten', p.opening_hours],
  ]

  return (
    <div>
      {zurueck}
      <div className="flex flex-wrap items-center gap-4">
        <span className={styles.logo} aria-hidden="true">
          {p.avatar_url ? <Bild adresse={p.avatar_url} alt="" /> : name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h2 className="text-[24px] [overflow-wrap:anywhere]">{name}</h2>
          <Marken marken={nutzerMarken(p)} />
        </div>
      </div>

      {hinweis && (
        <div className="mt-5">
          <Meldung art={hinweis.art}>{hinweis.text}</Meldung>
        </div>
      )}

      <div className={cx(styles.abschnitt, 'mt-6')}>
        <h2>Schritte</h2>
        {geschuetzt ? (
          <>
            <p className={styles.text}>
              {ich ? 'Das ist dein eigenes Konto.' : 'Das ist ein Admin-Konto.'} Admin-Konten lassen sich hier nicht
              sperren oder verändern.
            </p>
            {/* Ansehen ist kein Eingriff – der Weg zu den Terminen bleibt. */}
            <div className="mt-4">
              <Link href={`/betriebe/admin/termine?von=${p.id}`} className="btn-ghost">Termine dieses Kontos</Link>
            </div>
          </>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap gap-3">
              {p.banned_at ? knopf('entsperren', 'Entsperren') : knopf('sperren', 'Sperren')}
              {p.is_verified ? knopf('entverifizieren', 'Verifizierung entfernen') : knopf('verifizieren', 'Verifizieren')}
              {p.is_curated && (p.is_disabled ? knopf('aktivieren', 'Konto aktivieren') : knopf('deaktivieren', 'Konto deaktivieren'))}
              <Link href={`/betriebe/admin/termine?von=${p.id}`} className="btn-ghost">Termine dieses Kontos</Link>
            </div>
            {frage && (
              <Rueckfrage
                titel={SCHRITTE[frage].titel}
                text={SCHRITTE[frage].text}
                knopf={SCHRITTE[frage].knopf}
                laeuft={laeuft}
                onJa={() => void ausfuehren()}
                onNein={() => setFrage(null)}
              />
            )}
          </>
        )}
      </div>

      <div className={styles.abschnitt}>
        <h2>Profil</h2>
        <dl className={styles.angaben}>
          {angaben
            .filter(([, wert]) => wert && wert.trim())
            .map(([titel, wert]) => (
              <div key={titel}>
                <dt>{titel}</dt>
                <dd>{wert}</dd>
              </div>
            ))}
        </dl>
        {p.description?.trim() && <p className={styles.adminText}>{p.description}</p>}
      </div>

      <div className={styles.abschnitt}>
        <h2>Meldungen gegen dieses Konto</h2>
        {meldungenFehler ? (
          <div className="mt-3">
            <Meldung art="fehler">Die Meldungen ließen sich gerade nicht laden. Bitte lad die Seite neu.</Meldung>
          </div>
        ) : meldungen === null ? (
          <p className={styles.text}>Lädt …</p>
        ) : meldungen.length === 0 ? (
          <p className={styles.text}>Keine Meldungen.</p>
        ) : (
          <ul className={cx(styles.liste, 'mt-4')}>
            {meldungen.map((m) => (
              <li key={m.id} className={styles.eintrag}>
                <div>
                  <div className={styles.eintragZeit}>
                    {meldungsArt(m.target_type)} · {datumZeit(m.created_at)}
                  </div>
                  {m.target_summary && <div className={styles.eintragTitel}>{m.target_summary}</div>}
                  {m.reason && <div className={styles.eintragOrt}>Grund: {m.reason}</div>}
                  <div className={styles.eintragOrt}>Gemeldet von {m.reporter_name || 'unbekannt'}</div>
                  <Marken marken={[m.resolved_at ? 'Erledigt' : 'Offen']} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
