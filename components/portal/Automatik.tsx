'use client'

// Automatische Einträge aus den Öffnungszeiten („Café … hat geöffnet“).
//
// So hängt es zusammen:
//   • Im Profil steht ein Schalter (`profiles.auto_post_during_hours`).
//   • Je Wochentag gibt es eine Vorlage (Tabelle `business_event_templates`):
//     Titel, Ort, Plätze, Themen, Bilder – und ob der Tag mitmacht.
//   • Ein Dienst auf dem Server schaut alle paar Minuten nach und legt für
//     die nächsten Tage Einträge an, jeweils für die Zeit, in der laut
//     Öffnungszeiten im Profil geöffnet ist.
// Diese Seite ändert nur Schalter und Vorlagen. Danach stoßen wir – wie die
// App – zwei Datenbank-Funktionen an, die schon angelegte Einträge an die
// neue Vorlage anpassen.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Bild, Feld, Laedt, Meldung } from './Bausteine'
import OrtFeld from './OrtFeld'
import styles from './Portal.module.css'
import { ERLAUBTE_BILDER, ladeTerminBildHoch, loescheBild } from '@/lib/portal/bilder'
import {
  MAX_BILDER,
  MAX_THEMEN,
  PROFIL_SPALTEN,
  THEMEN,
  VORLAGE_SPALTEN,
  WOCHENTAGE,
  adresszeile,
  inhaltVon,
  leererInhalt,
  tagVon,
  themaKategorie,
  type Profil,
  type Vorlage,
  type VorlagenInhalt,
  type Wochentag,
} from '@/lib/portal/typen'

type Inhalte = Record<Wochentag, VorlagenInhalt>
type Aktiv = Record<Wochentag, boolean>
type Fehler = Partial<Record<'tage' | 'titel' | 'ort' | 'plaetze', string>>

const TAGE = WOCHENTAGE.map((w) => w.key)

function proTag<T>(wert: (tag: Wochentag) => T): Record<Wochentag, T> {
  return Object.fromEntries(TAGE.map((t) => [t, wert(t)])) as Record<Wochentag, T>
}

/** Zwei Vorlagen gelten als gleich, wenn jedes Feld übereinstimmt. */
function gleicherInhalt(a: VorlagenInhalt, b: VorlagenInhalt): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function unvollstaendig(i: VorlagenInhalt): 'titel' | 'ort' | null {
  if (!i.title.trim()) return 'titel'
  if (!i.location_title.trim()) return 'ort'
  return null
}

export default function Automatik({ profil }: { profil: Profil }) {
  const { supabase } = usePortal()
  const [zeilen, setZeilen] = useState<Vorlage[] | null>(null)
  const [ladeFehler, setLadeFehler] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let aktuell = true
    void supabase
      .from('business_event_templates')
      .select(VORLAGE_SPALTEN)
      .eq('business_id', profil.id)
      .then(({ data, error }) => {
        if (!aktuell) return
        if (error) setLadeFehler(true)
        else setZeilen((data ?? []) as unknown as Vorlage[])
      })
    return () => {
      aktuell = false
    }
  }, [supabase, profil.id])

  if (ladeFehler) return <Meldung art="fehler">Die Vorlagen ließen sich gerade nicht laden. Bitte lad die Seite neu.</Meldung>
  if (!zeilen) return <Laedt />
  // Das Formular startet erst, wenn die Vorlagen da sind – so kann es seine
  // Felder direkt mit den gespeicherten Werten füllen.
  return <AutomatikFormular profil={profil} zeilen={zeilen} />
}

/** Füllt die sieben Tage aus den gespeicherten Zeilen. */
function startInhalte(profil: Profil, zeilen: Vorlage[]): Inhalte {
  // Noch nie eingerichtet: mit Namen und Adresse aus dem Profil starten.
  const start: VorlagenInhalt = {
    ...leererInhalt(),
    title: `${profil.full_name} hat geöffnet`,
    location_title: profil.address ? adresszeile(profil) : '',
    city: profil.city,
    postal_code: profil.postal_code,
    latitude: profil.latitude,
    longitude: profil.longitude,
  }
  return proTag((t) => {
    const zeile = zeilen.find((z) => z.weekday === t)
    return zeile ? inhaltVon(zeile) : zeilen.length === 0 ? start : leererInhalt()
  })
}

function AutomatikFormular({ profil, zeilen }: { profil: Profil; zeilen: Vorlage[] }) {
  const { supabase, setProfil } = usePortal()

  const [an, setAn] = useState(profil.auto_post_during_hours)
  const [inhalte, setInhalte] = useState<Inhalte>(() => startInhalte(profil, zeilen))
  const [aktiv, setAktiv] = useState<Aktiv>(() => proTag((t) => zeilen.find((z) => z.weekday === t)?.is_enabled ?? true))
  /** true: Alle Tage teilen sich eine Vorlage – die des gewählten Tages. */
  const [gleich, setGleich] = useState(() => {
    const start = startInhalte(profil, zeilen)
    return TAGE.every((t) => gleicherInhalt(start[t], start.monday))
  })
  const [tag, setTag] = useState<Wochentag>('monday')
  const [plaetzeText, setPlaetzeText] = useState(() => {
    const montag = zeilen.find((z) => z.weekday === 'monday')
    return montag && montag.max_participants > 0 ? String(montag.max_participants) : '20'
  })

  const [bildLaedt, setBildLaedt] = useState(false)
  // Bilder, die hier hochgeladen, aber noch nicht gespeichert wurden.
  const [neueBilder, setNeueBilder] = useState<string[]>([])
  const [fehler, setFehler] = useState<Fehler>({})
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const [speichert, setSpeichert] = useState(false)

  const inhalt = inhalte[tag]
  const unbegrenzt = inhalt.max_participants === 0
  const tagAktiv = gleich || aktiv[tag]
  const ohneZeiten = TAGE.every((t) => tagVon(profil.opening_hours_json ?? {}, t).closed)
  const geschlosseneAktive = WOCHENTAGE.filter((w) => aktiv[w.key] && tagVon(profil.opening_hours_json ?? {}, w.key).closed)

  const aendere = (teil: Partial<VorlagenInhalt>) => setInhalte((alle) => ({ ...alle, [tag]: { ...alle[tag], ...teil } }))

  const tagWaehlen = (neu: Wochentag) => {
    setTag(neu)
    setFehler({})
    setPlaetzeText(inhalte[neu].max_participants > 0 ? String(inhalte[neu].max_participants) : '20')
  }

  const themaUmschalten = (slug: string) => {
    const themen = inhalt.themes.includes(slug)
      ? inhalt.themes.filter((s) => s !== slug)
      : inhalt.themes.length < MAX_THEMEN
        ? [...inhalt.themes, slug]
        : inhalt.themes
    // Die ältere Grobeinteilung (`topic`) folgt dem ersten Thema – wie in der App.
    aendere({ themes: themen, topic: themaKategorie(themen[0]) })
  }

  const bildWaehlen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0]
    e.target.value = ''
    if (!datei || !supabase) return
    setBildLaedt(true)
    setMeldung(null)
    try {
      const adresse = await ladeTerminBildHoch(supabase, profil.id, datei)
      setInhalte((alle) => ({ ...alle, [tag]: { ...alle[tag], event_images: [...alle[tag].event_images, adresse] } }))
      setNeueBilder((b) => [...b, adresse])
    } catch {
      setMeldung({ art: 'fehler', text: 'Das Bild ließ sich nicht hochladen. Erlaubt sind JPG, PNG und WebP bis 10 MB.' })
    }
    setBildLaedt(false)
  }

  const bildEntfernen = (adresse: string) => {
    aendere({ event_images: inhalt.event_images.filter((x) => x !== adresse) })
    // Nur ein noch nie gespeichertes Bild wird gleich gelöscht – und nur,
    // wenn kein anderer Tag es benutzt. Gespeicherte Bilder können noch an
    // schon angelegten Einträgen hängen und bleiben deshalb liegen.
    const woanders = TAGE.some((t) => t !== tag && inhalte[t].event_images.includes(adresse))
    if (supabase && neueBilder.includes(adresse) && !woanders) {
      setNeueBilder((b) => b.filter((x) => x !== adresse))
      void loescheBild(supabase, adresse)
    }
  }

  // Haken „Gleicher Eintrag an allen Tagen“. Beim Abwählen bekommt jeder Tag
  // den Stand, der gerade zu sehen ist – sonst gingen Änderungen verloren,
  // die mit gesetztem Haken gemacht wurden (die liegen nur beim gewählten Tag).
  const gleichUmschalten = (neu: boolean) => {
    if (!neu) setInhalte((alle) => proTag(() => alle[tag]))
    setGleich(neu)
  }

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || speichert) return
    setMeldung(null)

    // Geprüft wird nur, wenn die Automatik an ist – ausgeschaltet darf die
    // Vorlage ruhig halb fertig liegen bleiben.
    const f: Fehler = {}
    let springeZu: Wochentag | null = null
    if (an) {
      if (!TAGE.some((t) => aktiv[t])) f.tage = 'Bitte wähl mindestens einen Tag – oder schalte die Automatik aus.'
      // Bei „gleich für alle“ zählt die eine sichtbare Vorlage, sonst jeder aktive Tag.
      const zuPruefen = gleich ? [tag] : [tag, ...TAGE].filter((t, i, alle) => aktiv[t] && alle.indexOf(t) === i)
      for (const t of zuPruefen) {
        const luecke = unvollstaendig(inhalte[t])
        if (!luecke) continue
        if (luecke === 'titel') f.titel = 'Bitte gib einen Titel ein.'
        else f.ort = 'Bitte such den Ort und wähl einen Vorschlag aus.'
        if (t !== tag) springeZu = t
        break
      }
      if (tagAktiv && !unbegrenzt && !springeZu) {
        const n = Number(plaetzeText)
        if (!/^\d+$/.test(plaetzeText.trim()) || n < 2 || n > 9999) f.plaetze = 'Bitte gib eine Zahl zwischen 2 und 9999 ein.'
      }
    }
    if (springeZu) tagWaehlen(springeZu)
    setFehler(f)
    if (Object.keys(f).length > 0) {
      const name = WOCHENTAGE.find((w) => w.key === springeZu)?.lang
      setMeldung({
        art: 'fehler',
        text: name ? `Für ${name} fehlt noch etwas – schau bei den rot markierten Feldern.` : 'Da fehlt noch etwas – schau bei den rot markierten Feldern.',
      })
      return
    }

    setSpeichert(true)

    // 1. Die sieben Vorlagen. „upsert“ heißt: anlegen, wenn es die Zeile für
    //    diesen Betrieb und Wochentag noch nicht gibt, sonst überschreiben.
    //    Die Vorlagen kommen vor dem Schalter: Scheitert dieser Schritt, ist
    //    noch nichts umgestellt.
    const zeilen = TAGE.map((t) => {
      const i = gleich ? inhalte[tag] : inhalte[t]
      return {
        business_id: profil.id,
        weekday: t,
        is_enabled: aktiv[t],
        title: i.title.trim().replace(/\s+/g, ' '),
        description: i.description.trim(),
        location_title: i.location_title.trim(),
        city: i.city.trim(),
        postal_code: i.postal_code.trim(),
        latitude: i.latitude,
        longitude: i.longitude,
        max_participants: i.max_participants,
        visibility: i.visibility,
        chat_mode: i.chat_mode,
        event_images: i.event_images,
        topic: i.topic,
        themes: i.themes.slice(0, MAX_THEMEN),
      }
    })
    const { error: vorlagenFehler } = await supabase.from('business_event_templates').upsert(zeilen, { onConflict: 'business_id,weekday' })
    if (vorlagenFehler) {
      setSpeichert(false)
      setMeldung({ art: 'fehler', text: 'Die Vorlage ließ sich nicht speichern. Bitte probier es noch einmal.' })
      return
    }
    setNeueBilder([])

    // 2. Der Schalter im Profil.
    const { data: neuesProfil, error: profilFehler } = await supabase
      .from('profiles')
      .update({ auto_post_during_hours: an })
      .eq('id', profil.id)
      .select(PROFIL_SPALTEN)
      .maybeSingle()
    if (profilFehler || !neuesProfil) {
      setSpeichert(false)
      setMeldung({
        art: 'fehler',
        text: 'Die Vorlage ist gespeichert, der Schalter für die Automatik aber nicht. Bitte speichere noch einmal.',
      })
      return
    }
    setProfil(neuesProfil as unknown as Profil)
    if (gleich) setInhalte(proTag(() => inhalte[tag]))

    // 3. Schon angelegte Einträge nachziehen: erst Titel, Ort und Bilder,
    //    dann Zeiten und abgeschaltete Tage. Klappt das nicht, ist die
    //    Vorlage trotzdem gespeichert – sie greift dann ab dem nächsten Eintrag.
    //    Beide Ergebnisse werden ausgewertet: Die Meldung unten sagt nur,
    //    was wirklich passiert ist.
    const { data: abgleich, error: inhaltFehler } = await supabase
      .rpc('sync_business_event_content')
      .then((r) => r, () => ({ data: null, error: true as const }))
    const { error: zeitenFehler } = await supabase
      .rpc('sync_business_event_times')
      .then((r) => r, () => ({ error: true as const }))
    const abgleichOk = !inhaltFehler && !zeitenFehler
    const geaendert = ((abgleich ?? []) as Array<{ event_id: string; status: string }>).filter((z) => z.status === 'updated').map((z) => z.event_id)
    if (geaendert.length > 0) {
      // Wer bei einem dieser Einträge zugesagt hat, erfährt von der Änderung.
      void supabase.functions
        .invoke('send-event-content-changed-notification', { body: { event_ids: geaendert } })
        .then(() => undefined, () => undefined)
    }

    setSpeichert(false)
    if (!abgleichOk) {
      // Vorlage und Schalter sind gespeichert, der Abgleich der schon
      // angelegten Einträge aber nicht (oder nur zum Teil).
      setMeldung({
        art: 'fehler',
        text: an
          ? 'Die Vorlage ist gespeichert und gilt für neue Einträge. Die schon angelegten Einträge ließen sich aber nicht vollständig anpassen. Bitte speichere noch einmal.'
          : 'Die Automatik ist ausgeschaltet. Der Abgleich der schon angelegten Einträge hat aber nicht geklappt. Bitte speichere noch einmal.',
      })
      return
    }
    setMeldung({
      art: 'ok',
      text: an
        ? 'Gespeichert. Neue Einträge erscheinen innerhalb weniger Minuten in der App, bestehende sind angepasst.'
        : 'Gespeichert. Die Automatik ist aus; noch nicht begonnene Einträge ohne Zusagen sind entfernt.',
    })
  }

  return (
    <form onSubmit={speichern} noValidate>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[26px]">Automatische Einträge</h2>
        <Link href="/betriebe/profil" className="text-[14.5px] text-ink-soft underline underline-offset-4 hover:text-ink">
          Zurück zum Profil
        </Link>
      </div>

      <div className={styles.abschnitt}>
        <p className={styles.text} style={{ marginTop: 0 }}>
          An jedem Tag, an dem ihr laut Öffnungszeiten geöffnet habt, erscheint ein Eintrag in der App und auf der
          Website – von der Öffnung bis zum Schluss. Die Uhrzeiten kommen aus dem{' '}
          <Link href="/betriebe/profil" className="text-accent underline underline-offset-4">Profil</Link>.
        </p>
        <label className={`${styles.haken} mt-5`}>
          <input type="checkbox" checked={an} onChange={(e) => setAn(e.target.checked)} />
          <span>
            <strong className="text-ink">Öffnungszeiten automatisch als Einträge zeigen</strong>
            <br />
            Ausschalten entfernt die noch nicht begonnenen Einträge, bei denen niemand zugesagt hat.
          </span>
        </label>
        {an && ohneZeiten && (
          <div className="mt-5">
            <Meldung art="fehler">
              Im Profil sind noch keine Öffnungszeiten eingetragen – ohne die erscheint kein Eintrag.{' '}
              <Link href="/betriebe/profil">Öffnungszeiten eintragen</Link>
            </Meldung>
          </div>
        )}
      </div>

      {an && (
        <>
          <div className={styles.abschnitt}>
            <h2>An welchen Tagen?</h2>
            <div className={`${styles.auswahl} mt-5`} role="group" aria-label="Tage mit automatischem Eintrag">
              {WOCHENTAGE.map((w) => (
                <button
                  key={w.key}
                  type="button"
                  className={styles.chip}
                  aria-pressed={aktiv[w.key]}
                  aria-label={w.lang}
                  onClick={() => setAktiv((a) => ({ ...a, [w.key]: !a[w.key] }))}
                >
                  {w.kurz}
                </button>
              ))}
            </div>
            {fehler.tage ? (
              <p className={styles.feldFehler} role="alert">{fehler.tage}</p>
            ) : geschlosseneAktive.length > 0 && !ohneZeiten ? (
              <p className={styles.feldHinweis}>
                Laut Profil geschlossen: {geschlosseneAktive.map((w) => w.lang).join(', ')}. An diesen Tagen erscheint
                kein Eintrag.
              </p>
            ) : null}

            <label className={`${styles.haken} mt-6`}>
              <input type="checkbox" checked={gleich} onChange={(e) => gleichUmschalten(e.target.checked)} />
              <span>
                <strong className="text-ink">Gleicher Eintrag an allen Tagen</strong>
                <br />
                {gleich ? 'Alle Tage teilen sich Titel, Ort und Details.' : 'Jeder Tag hat seinen eigenen Eintrag.'}
              </span>
            </label>

            {!gleich && (
              <div className="mt-6">
                <span className="label">Tag bearbeiten</span>
                <div className={styles.auswahl} role="group" aria-label="Tag bearbeiten">
                  {WOCHENTAGE.map((w) => (
                    <button key={w.key} type="button" className={styles.chip} aria-pressed={tag === w.key} aria-label={w.lang} onClick={() => tagWaehlen(w.key)}>
                      {w.kurz}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className={styles.abschnitt}>
            <h2>{gleich ? 'Der Eintrag' : `Der Eintrag am ${WOCHENTAGE.find((w) => w.key === tag)?.lang}`}</h2>
            {!tagAktiv ? (
              <p className={styles.text}>
                Dieser Tag ist abgeschaltet. Wähl ihn oben bei „An welchen Tagen?“ aus, um einen Eintrag festzulegen.
              </p>
            ) : (
              <div className={styles.felder}>
                <Feld id="titel" label="Titel" fehler={fehler.titel}>
                  <input
                    id="titel"
                    className={`field ${fehler.titel ? 'field-error' : ''}`}
                    maxLength={120}
                    placeholder={`${profil.full_name} hat geöffnet`}
                    value={inhalt.title}
                    onChange={(e) => aendere({ title: e.target.value })}
                    aria-invalid={Boolean(fehler.titel)}
                  />
                </Feld>
                <Feld id="beschreibung" label="Beschreibung" hinweis="Freiwillig – z. B. was es heute gibt.">
                  <textarea
                    id="beschreibung"
                    className="field resize-y"
                    rows={3}
                    maxLength={4000}
                    value={inhalt.description}
                    onChange={(e) => aendere({ description: e.target.value })}
                  />
                </Feld>
                <Feld id="ort" label="Ort" fehler={fehler.ort}>
                  <OrtFeld
                    id="ort"
                    ohneHausnummer
                    gewaehlt={inhalt.location_title}
                    fehler={Boolean(fehler.ort)}
                    onWahl={(o) => aendere({ location_title: o.anzeige, city: o.stadt || profil.city, postal_code: o.plz, latitude: o.lat, longitude: o.lng })}
                    onAendern={() => aendere({ location_title: '', city: '', postal_code: '', latitude: null, longitude: null })}
                  />
                </Feld>

                <div>
                  <span className="label">Plätze</span>
                  <div className={styles.auswahl} role="group" aria-label="Plätze">
                    <button type="button" className={styles.chip} aria-pressed={unbegrenzt} onClick={() => aendere({ max_participants: 0 })}>
                      Ohne Limit
                    </button>
                    <button
                      type="button"
                      className={styles.chip}
                      aria-pressed={!unbegrenzt}
                      onClick={() => aendere({ max_participants: Math.max(2, Number(plaetzeText) || 20) })}
                    >
                      Begrenzt
                    </button>
                    {!unbegrenzt && (
                      <input
                        className={`field max-w-[130px] ${fehler.plaetze ? 'field-error' : ''}`}
                        inputMode="numeric"
                        aria-label="Anzahl der Plätze"
                        value={plaetzeText}
                        onChange={(e) => {
                          const text = e.target.value.replace(/\D/g, '').slice(0, 4)
                          setPlaetzeText(text)
                          if (Number(text) >= 2) aendere({ max_participants: Number(text) })
                        }}
                      />
                    )}
                  </div>
                  {fehler.plaetze && <p className={styles.feldFehler} role="alert">{fehler.plaetze}</p>}
                </div>

                <div>
                  <span className="label">Themen (bis zu {MAX_THEMEN})</span>
                  <div className={styles.auswahl} role="group" aria-label="Themen">
                    {THEMEN.map((t) => (
                      <button
                        key={t.slug}
                        type="button"
                        className={styles.chip}
                        aria-pressed={inhalt.themes.includes(t.slug)}
                        disabled={!inhalt.themes.includes(t.slug) && inhalt.themes.length >= MAX_THEMEN}
                        onClick={() => themaUmschalten(t.slug)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <p className={styles.feldHinweis}>Ohne Auswahl ordnet beActive den Eintrag anhand des Titels selbst ein.</p>
                </div>

                <div>
                  <span className="label">Bilder (bis zu {MAX_BILDER})</span>
                  <div className={styles.bilder}>
                    {inhalt.event_images.map((b) => (
                      <div key={b} className={styles.kachel}>
                        <Bild adresse={b} alt="Bild zum Eintrag" />
                        <button type="button" aria-label="Bild entfernen" onClick={() => bildEntfernen(b)}>×</button>
                      </div>
                    ))}
                    {inhalt.event_images.length < MAX_BILDER && (
                      <label className={styles.kachelNeu}>
                        {bildLaedt ? 'Lädt hoch …' : '+ Bild'}
                        <input type="file" accept={ERLAUBTE_BILDER} className={styles.unsichtbar} onChange={bildWaehlen} disabled={bildLaedt} />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <div className={styles.leiste}>
        <button type="submit" className="btn" disabled={speichert || bildLaedt}>
          {speichert ? 'Wird gespeichert …' : 'Änderungen speichern'}
        </button>
        {meldung && <div className="min-w-[240px] flex-1"><Meldung art={meldung.art}>{meldung.text}</Meldung></div>}
      </div>
    </form>
  )
}
