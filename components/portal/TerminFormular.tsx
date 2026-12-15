'use client'

// Termin oder Angebot anlegen und bearbeiten. Ein Angebot ist in der
// Datenbank ein ganz normaler Termin, bei dem `is_discounted` gesetzt ist
// und eine der drei Rabatt-Arten ausgefüllt wurde.
//
// Die Wege sind dieselben wie in der App:
//   anlegen   → Datenbank-Funktion `create_event`
//   ändern    → direktes Update der eigenen Zeile in `events`
//   löschen   → Datenbank-Funktion `archive_own_event` (die Zeile bleibt,
//               bekommt aber ein Lösch-Datum und ist nirgends mehr zu sehen)
// Danach wird jeweils die passende Benachrichtigungs-Funktion angestoßen,
// damit Follower und Teilnehmende eine Push-Nachricht bekommen.

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Bild, Feld, Meldung, cx } from './Bausteine'
import OrtFeld from './OrtFeld'
import PersonenSuche from './PersonenSuche'
import styles from './Portal.module.css'
import { ERLAUBTE_BILDER, ladeTerminBildHoch, loescheBild } from '@/lib/portal/bilder'
import {
  MAX_BILDER,
  MAX_THEMEN,
  THEMEN,
  WIEDERHOLUNGEN,
  WOCHENTAGE,
  ZIELGRUPPEN,
  adresszeile,
  fuerEingabe,
  lesePreis,
  themaKategorie,
  type Person,
  type Profil,
  type RabattArt,
  type Termin,
  type Wiederholung,
  type Wochentag,
  type Zielgruppe,
} from '@/lib/portal/typen'

type Feldname = 'titel' | 'rabatt' | 'start' | 'ende' | 'tage' | 'ort' | 'plaetze' | 'zielgruppe' | 'ticket'
type Fehler = Partial<Record<Feldname, string>>

type OrtWert = { anzeige: string; city: string; postal_code: string; latitude: number | null; longitude: number | null }

type Einblick = { views: number; bookmarks: number; joined: number; codes_redeemed: number }

const RABATT_ARTEN: Array<{ key: RabattArt; label: string }> = [
  { key: 'percent', label: 'Prozent' },
  { key: 'price', label: 'Preis' },
  { key: 'deal', label: 'Aktion' },
]

/** Vorschlag für einen neuen Termin: nächste volle Stunde, zwei Stunden lang. */
function startVorschlag(): { start: string; ende: string } {
  const start = new Date()
  start.setMinutes(0, 0, 0)
  start.setHours(start.getHours() + 1)
  const ende = new Date(start.getTime() + 2 * 60 * 60 * 1000)
  return { start: fuerEingabe(start), ende: fuerEingabe(ende) }
}

function preisText(p: number | null): string {
  return p === null ? '' : String(p).replace('.', ',')
}

export default function TerminFormular({
  profil,
  termin,
  alsAngebot,
}: {
  profil: Profil
  /** null = neuer Termin */
  termin: Termin | null
  alsAngebot: boolean
}) {
  const router = useRouter()
  const { supabase, session } = usePortal()
  const userId = session?.user.id

  const [vorschlag] = useState(startVorschlag)

  const [angebot, setAngebot] = useState(termin ? termin.is_discounted : alsAngebot)
  const [titel, setTitel] = useState(termin?.title ?? '')
  const [beschreibung, setBeschreibung] = useState(termin?.description ?? '')

  const [rabattArt, setRabattArt] = useState<RabattArt>(termin?.discount_kind ?? 'percent')
  const [prozent, setProzent] = useState(termin?.discount_percent ? String(termin.discount_percent) : '')
  const [normalpreis, setNormalpreis] = useState(preisText(termin?.original_price ?? null))
  const [aktionspreis, setAktionspreis] = useState(preisText(termin?.discounted_price ?? null))
  const [aktion, setAktion] = useState(termin?.discount_label ?? '')

  const [start, setStart] = useState(termin ? fuerEingabe(new Date(termin.starts_at)) : vorschlag.start)
  const [ende, setEnde] = useState(termin ? fuerEingabe(new Date(termin.ends_at)) : vorschlag.ende)
  const [wiederholung, setWiederholung] = useState<Wiederholung>(termin?.recurrence_type ?? 'none')
  const [tage, setTage] = useState<Wochentag[]>(termin?.recurrence_days ?? [])

  const [ort, setOrt] = useState<OrtWert>(() =>
    termin
      ? { anzeige: termin.location_title, city: termin.city, postal_code: termin.postal_code, latitude: termin.latitude, longitude: termin.longitude }
      : {
          // Neue Termine finden in der Regel im eigenen Laden statt.
          anzeige: profil.address ? adresszeile(profil) : '',
          city: profil.city,
          postal_code: profil.postal_code,
          latitude: profil.latitude,
          longitude: profil.longitude,
        },
  )

  const [unbegrenzt, setUnbegrenzt] = useState(termin ? termin.max_participants === 0 : true)
  const [plaetze, setPlaetze] = useState(termin && termin.max_participants > 0 ? String(termin.max_participants) : '20')
  const [zielgruppe, setZielgruppe] = useState<Zielgruppe>(termin?.audience ?? 'everyone')
  const [personen, setPersonen] = useState<Person[]>([])
  // Bei einem bestehenden Termin „für bestimmte Personen“ wird die Liste erst geladen.
  const [personenLaden, setPersonenLaden] = useState(termin?.audience === 'selected')
  // true: Die bisherige Auswahl ließ sich nicht laden. Dann darf nicht
  // gespeichert werden – sonst würde die echte Liste durch eine leere ersetzt.
  const [personenFehler, setPersonenFehler] = useState(false)
  const [themen, setThemen] = useState<string[]>(termin?.themes ?? [])
  const [ticket, setTicket] = useState(termin?.ticket_url ?? '')
  const [bilder, setBilder] = useState<string[]>(termin?.event_images ?? [])
  const [bildLaedt, setBildLaedt] = useState(false)
  // Bilder, die in diesem Formular hochgeladen, aber noch nicht gespeichert wurden.
  const [neueBilder, setNeueBilder] = useState<string[]>([])

  const [fehler, setFehler] = useState<Fehler>({})
  const [meldung, setMeldung] = useState('')
  const [speichert, setSpeichert] = useState(false)
  const [loeschFrage, setLoeschFrage] = useState(false)
  const [einblick, setEinblick] = useState<Einblick | null>(null)

  // Kennzahlen zu einem bestehenden Termin (nur der eigene Betrieb darf sie lesen).
  useEffect(() => {
    if (!supabase || !termin) return
    let aktuell = true
    void supabase.rpc('get_event_insights', { p_event_id: termin.id }).then(({ data }) => {
      const zeile = Array.isArray(data) ? (data[0] as Einblick | undefined) : undefined
      if (aktuell && zeile) setEinblick(zeile)
    })
    return () => {
      aktuell = false
    }
  }, [supabase, termin])

  // Wer bisher eingeladen ist (nur der eigene Betrieb darf die Liste lesen).
  useEffect(() => {
    if (!supabase || !termin || termin.audience !== 'selected') return
    let aktuell = true
    void supabase.rpc('get_event_audience_profiles', { p_event_id: termin.id }).then(({ data, error }) => {
      if (!aktuell) return
      if (error) {
        setPersonenFehler(true)
        setPersonenLaden(false)
        return
      }
      const zeilen = (data ?? []) as Array<{ profile_id: string; full_name: string | null; city: string | null; avatar_url: string | null }>
      setPersonen(zeilen.map((z) => ({ id: z.profile_id, name: z.full_name?.trim() || 'Mitglied', stadt: z.city?.trim() ?? '', avatar: z.avatar_url ?? '' })))
      setPersonenLaden(false)
    })
    return () => {
      aktuell = false
    }
  }, [supabase, termin])

  const personUmschalten = (p: Person) =>
    setPersonen((alle) => (alle.some((x) => x.id === p.id) ? alle.filter((x) => x.id !== p.id) : [...alle, p]))

  const themaUmschalten = (slug: string) =>
    setThemen((t) => (t.includes(slug) ? t.filter((s) => s !== slug) : t.length < MAX_THEMEN ? [...t, slug] : t))

  const tagUmschalten = (tag: Wochentag) =>
    setTage((t) => (t.includes(tag) ? t.filter((x) => x !== tag) : [...t, tag]))

  // Wer den Beginn verschiebt, will fast immer dieselbe Dauer behalten.
  const startAendern = (neu: string) => {
    const alt = new Date(start).getTime()
    const dauer = new Date(ende).getTime() - alt
    setStart(neu)
    const neuMs = new Date(neu).getTime()
    if (Number.isFinite(neuMs) && Number.isFinite(dauer) && dauer > 0) setEnde(fuerEingabe(new Date(neuMs + dauer)))
  }

  const bildWaehlen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0]
    e.target.value = ''
    if (!datei || !supabase || !userId) return
    setBildLaedt(true)
    setMeldung('')
    try {
      const adresse = await ladeTerminBildHoch(supabase, userId, datei)
      setBilder((b) => [...b, adresse])
      setNeueBilder((b) => [...b, adresse])
    } catch {
      setMeldung('Das Bild ließ sich nicht hochladen. Erlaubt sind JPG, PNG und WebP bis 10 MB.')
    }
    setBildLaedt(false)
  }

  const bildEntfernen = (adresse: string) => {
    setBilder((alle) => alle.filter((x) => x !== adresse))
    // Ein Bild, das noch nie gespeichert war, kann gleich aus dem Speicher
    // weg. Gespeicherte bleiben liegen – der Termin zeigt sie noch, bis die
    // Änderung gespeichert ist.
    if (supabase && neueBilder.includes(adresse)) {
      setNeueBilder((b) => b.filter((x) => x !== adresse))
      void loescheBild(supabase, adresse)
    }
  }

  /** Prüft das Formular. Die Regeln entsprechen denen der App und der Datenbank. */
  const pruefe = (): Fehler => {
    const f: Fehler = {}
    if (!titel.trim()) f.titel = 'Bitte gib einen Titel ein.'

    if (angebot) {
      if (rabattArt === 'percent') {
        const p = Number(prozent)
        if (!/^\d+$/.test(prozent.trim()) || p < 1 || p > 99) f.rabatt = 'Bitte gib einen Rabatt zwischen 1 und 99 % ein.'
      } else if (rabattArt === 'price') {
        const normal = lesePreis(normalpreis)
        const reduziert = lesePreis(aktionspreis)
        if (normal === null || normal <= 0) f.rabatt = 'Bitte gib den normalen Preis ein, z. B. 12,50.'
        else if (reduziert === null) f.rabatt = 'Bitte gib den Angebotspreis ein, z. B. 8.'
        else if (reduziert >= normal) f.rabatt = 'Der Angebotspreis muss unter dem normalen Preis liegen.'
      } else if (!aktion.trim()) {
        f.rabatt = 'Bitte beschreib die Aktion kurz, z. B. „2 für 1“.'
      }
    }

    const startMs = new Date(start).getTime()
    const endeMs = new Date(ende).getTime()
    if (!Number.isFinite(startMs)) f.start = 'Bitte gib an, wann es losgeht.'
    else if (!termin && startMs < Date.now() - 5 * 60 * 1000 && endeMs <= Date.now()) {
      f.start = 'Der Termin liegt in der Vergangenheit.'
    } else if (termin && new Date(termin.starts_at).getTime() <= Date.now() && startMs > Date.now()) {
      f.start = 'Der Beginn eines schon laufenden Termins lässt sich nicht in die Zukunft verschieben.'
    }
    if (!Number.isFinite(endeMs)) f.ende = 'Bitte gib an, wann es endet.'
    else if (Number.isFinite(startMs) && endeMs <= startMs) f.ende = 'Das Ende muss nach dem Beginn liegen.'

    if (wiederholung === 'custom' && tage.length === 0) f.tage = 'Bitte wähl mindestens einen Wochentag.'
    if (!ort.anzeige.trim() || ort.city.trim().length < 2) f.ort = 'Bitte such den Ort und wähl einen Vorschlag aus.'

    if (!unbegrenzt) {
      const n = Number(plaetze)
      if (!/^\d+$/.test(plaetze.trim()) || n < 2 || n > 9999) f.plaetze = 'Bitte gib eine Zahl zwischen 2 und 9999 ein.'
    }

    if (zielgruppe === 'selected' && personenFehler) {
      f.zielgruppe = 'Die bisherige Auswahl ließ sich nicht laden. Bitte lad die Seite neu.'
    } else if (zielgruppe === 'selected' && !personenLaden && personen.length === 0) {
      f.zielgruppe = 'Bitte wähl mindestens eine Person aus.'
    }

    const link = ticket.trim()
    if (link) {
      try {
        const u = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`)
        if (!u.hostname.includes('.')) f.ticket = 'Das sieht nicht nach einer Web-Adresse aus.'
      } catch {
        f.ticket = 'Das sieht nicht nach einer Web-Adresse aus.'
      }
    }
    return f
  }

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || !userId || speichert || personenLaden) return
    setMeldung('')
    const f = pruefe()
    setFehler(f)
    if (Object.keys(f).length > 0) {
      setMeldung('Da fehlt noch etwas – schau bei den rot markierten Feldern.')
      return
    }

    const startIso = new Date(start).toISOString()
    const endeIso = new Date(ende).toISOString()
    const link = ticket.trim() ? (/^https?:\/\//i.test(ticket.trim()) ? ticket.trim() : `https://${ticket.trim()}`) : null
    // Nur die Felder der gewählten Rabatt-Art gehen mit, der Rest ist leer.
    const rabatt = {
      is_discounted: angebot,
      discount_kind: angebot ? rabattArt : null,
      discount_percent: angebot && rabattArt === 'percent' ? Number(prozent) : null,
      original_price: angebot && rabattArt === 'price' ? lesePreis(normalpreis) : null,
      discounted_price: angebot && rabattArt === 'price' ? lesePreis(aktionspreis) : null,
      discount_label: angebot && rabattArt === 'deal' ? aktion.trim().replace(/\s+/g, ' ').slice(0, 40) : null,
    }
    const gemeinsam = {
      title: titel.trim().replace(/\s+/g, ' '),
      description: beschreibung.trim(),
      city: ort.city.trim(),
      postal_code: ort.postal_code.trim(),
      location_title: ort.anzeige.trim(),
      max_participants: unbegrenzt ? 0 : Number(plaetze),
      recurrence_type: wiederholung,
      recurrence_days: wiederholung === 'custom' ? tage : [],
      event_images: bilder,
    }
    const eingeladen = zielgruppe === 'selected' ? personen.map((p) => p.id) : []

    setSpeichert(true)

    if (!termin) {
      // PostgREST findet die Funktion über die Namen der Parameter – deshalb
      // gehen alle mit, auch die leeren.
      const { data: neueId, error } = await supabase.rpc('create_event', {
        p_title: gemeinsam.title,
        p_description: gemeinsam.description,
        p_city: gemeinsam.city,
        p_postal_code: gemeinsam.postal_code,
        p_location_title: gemeinsam.location_title,
        p_latitude: ort.latitude,
        p_longitude: ort.longitude,
        // „business“ kennzeichnet den Termin als den eines Betriebs.
        p_category: 'business',
        p_starts_at: startIso,
        p_ends_at: endeIso,
        p_max_participants: gemeinsam.max_participants,
        p_visibility: 'open',
        p_chat_mode: 'full',
        p_audience: zielgruppe,
        p_event_images: gemeinsam.event_images,
        p_recurrence_type: gemeinsam.recurrence_type,
        p_recurrence_days: gemeinsam.recurrence_days,
        p_is_discounted: rabatt.is_discounted,
        p_original_price: rabatt.original_price,
        p_discounted_price: rabatt.discounted_price,
        // Die Funktion legt Termin und Einladungsliste in einem Schritt an –
        // entweder beides oder nichts.
        p_audience_user_ids: eingeladen,
        p_topic: themaKategorie(themen[0]),
        p_discount_kind: rabatt.discount_kind,
        p_discount_percent: rabatt.discount_percent,
        p_discount_label: rabatt.discount_label,
        p_min_age: null,
        p_max_age: null,
        p_ticket_url: link,
        p_language: null,
        p_themes: themen.length > 0 ? themen : null,
      })
      if (error || !neueId) {
        setSpeichert(false)
        setMeldung('Das Anlegen hat nicht geklappt. Bitte probier es noch einmal.')
        return
      }
      // Follower des Betriebs bekommen eine Push-Nachricht. Scheitert das,
      // steht der Termin trotzdem.
      void supabase.functions
        .invoke('send-followed-event-notification', { body: { event_id: neueId } })
        .then(() => undefined, () => undefined)
      // Bei „Nur Follower“ und „Bestimmte Personen“ geht zusätzlich eine
      // Einladung an genau diese Leute.
      if (zielgruppe !== 'everyone') {
        void supabase.functions
          .invoke('send-event-invitation-notification', { body: { event_id: neueId } })
          .then(() => undefined, () => undefined)
      }
      router.push('/betriebe')
      return
    }

    // ── Bestehenden Termin ändern ─────────────────────────────────────
    const zeitVerschoben =
      Math.abs(new Date(termin.starts_at).getTime() - new Date(startIso).getTime()) > 1000 ||
      Math.abs(new Date(termin.ends_at).getTime() - new Date(endeIso).getTime()) > 1000
    // Themen, die die Datenbank selbst aus dem Titel abgeleitet hat, sollen
    // „automatisch“ bleiben. Nur eine eigene Auswahl gilt als festgelegt.
    const themenGeaendert = themen.join(',') !== termin.themes.join(',')
    const themenFest = themen.length > 0 && (termin.themes_manual || themenGeaendert)

    const aenderung: Record<string, unknown> = {
      ...gemeinsam,
      ...rabatt,
      starts_at: startIso,
      ends_at: endeIso,
      ticket_url: link,
      topic: themaKategorie(themen[0]) ?? termin.topic,
      themes: themen,
      themes_manual: themenFest,
      audience: zielgruppe,
    }
    if (ort.latitude !== null && ort.longitude !== null) {
      aenderung.latitude = ort.latitude
      aenderung.longitude = ort.longitude
    }
    if (zeitVerschoben) aenderung.times_updated_at = new Date().toISOString()

    const { data, error } = await supabase
      .from('events')
      .update(aenderung)
      .eq('id', termin.id)
      .eq('creator_id', userId)
      .is('deleted_at', null)
      .select('id')
      .maybeSingle()
    if (error || !data) {
      setSpeichert(false)
      // 22023: Die Datenbank lässt das Platzlimit nicht unter die Zahl der
      // Leute sinken, die schon zugesagt haben.
      if (error?.code === '22023') {
        setFehler({ plaetze: 'Es haben schon mehr Leute zugesagt, als das neue Limit erlaubt.' })
        setMeldung('Das Platzlimit ist zu niedrig.')
      } else {
        setMeldung('Das Speichern hat nicht geklappt. Bitte probier es noch einmal.')
      }
      return
    }
    // Einladungsliste ersetzen – auch leeren, wenn der Termin nicht mehr
    // „für bestimmte Personen“ ist. Eine Datenbank-Funktion macht Löschen und
    // Neu-Eintragen in einem Schritt.
    if (zielgruppe === 'selected' || termin.audience === 'selected') {
      const { error: listenFehler } = await supabase.rpc('replace_event_audience', { p_event_id: termin.id, p_user_ids: eingeladen })
      if (listenFehler) {
        setSpeichert(false)
        setMeldung('Der Termin ist gespeichert, aber die Liste der eingeladenen Personen nicht. Bitte speichere noch einmal.')
        return
      }
    }
    if (zeitVerschoben) {
      // Wer zugesagt hat, erfährt von der neuen Zeit.
      void supabase.functions
        .invoke('send-event-times-changed-notification', { body: { event_ids: [termin.id] } })
        .then(() => undefined, () => undefined)
    }
    router.push('/betriebe')
  }

  const loeschen = async () => {
    if (!supabase || !termin || speichert) return
    setSpeichert(true)
    setMeldung('')
    const { error } = await supabase.rpc('archive_own_event', { p_event_id: termin.id })
    if (error) {
      setSpeichert(false)
      setLoeschFrage(false)
      setMeldung('Das Löschen hat nicht geklappt. Bitte probier es noch einmal.')
      return
    }
    // Wer zugesagt hatte, bekommt die Absage als Push-Nachricht.
    void supabase.functions
      .invoke('send-event-cancelled-notification', { body: { event_id: termin.id } })
      .then(() => undefined, () => undefined)
    router.push('/betriebe')
  }

  const wort = angebot ? 'Angebot' : 'Termin'

  return (
    <form onSubmit={speichern} noValidate>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[26px]">{termin ? `${wort} bearbeiten` : angebot ? 'Neues Angebot' : 'Neuer Termin'}</h2>
        <Link href="/betriebe" className="text-[14.5px] text-ink-soft underline underline-offset-4 hover:text-ink">
          Abbrechen
        </Link>
      </div>

      {termin && einblick && (
        <div className={cx(styles.zahlen, 'mb-10')}>
          <div className={styles.zahl}><strong>{einblick.views}</strong><span>Aufrufe</span></div>
          <div className={styles.zahl}><strong>{einblick.bookmarks}</strong><span>gemerkt</span></div>
          <div className={styles.zahl}><strong>{einblick.joined}</strong><span>Zusagen</span></div>
          {termin.is_discounted && (
            <div className={styles.zahl}><strong>{einblick.codes_redeemed}</strong><span>Angebot aufgerufen</span></div>
          )}
        </div>
      )}

      <div className={styles.abschnitt}>
        <h2>Was ist es?</h2>
        <div className={styles.felder}>
          <div className={styles.auswahl} role="group" aria-label="Art">
            <button type="button" className={styles.chip} aria-pressed={!angebot} onClick={() => setAngebot(false)}>
              Termin
            </button>
            <button type="button" className={styles.chip} aria-pressed={angebot} onClick={() => setAngebot(true)}>
              Angebot mit Rabatt
            </button>
          </div>

          <Feld id="titel" label="Titel" fehler={fehler.titel}>
            <input
              id="titel"
              className={`field ${fehler.titel ? 'field-error' : ''}`}
              maxLength={120}
              placeholder={angebot ? 'z. B. Kaffee und Kuchen am Nachmittag' : 'z. B. Quizabend'}
              value={titel}
              onChange={(e) => setTitel(e.target.value)}
              aria-invalid={Boolean(fehler.titel)}
            />
          </Feld>
          <Feld id="beschreibung" label={angebot ? 'Was ist im Angebot?' : 'Beschreibung'} hinweis="Freiwillig – aber zwei Sätze helfen.">
            <textarea
              id="beschreibung"
              className="field resize-y"
              rows={4}
              maxLength={4000}
              value={beschreibung}
              onChange={(e) => setBeschreibung(e.target.value)}
            />
          </Feld>
        </div>
      </div>

      {angebot && (
        <div className={styles.abschnitt}>
          <h2>Der Rabatt</h2>
          <div className={styles.felder}>
            <div className={styles.auswahl} role="group" aria-label="Art des Rabatts">
              {RABATT_ARTEN.map((r) => (
                <button key={r.key} type="button" className={styles.chip} aria-pressed={rabattArt === r.key} onClick={() => setRabattArt(r.key)}>
                  {r.label}
                </button>
              ))}
            </div>

            {rabattArt === 'percent' && (
              <Feld id="prozent" label="Rabatt in Prozent" fehler={fehler.rabatt} hinweis="Bezugspreis ist euer niedrigster Preis der letzten 30 Tage (§ 11 PAngV).">
                <input
                  id="prozent"
                  className={`field max-w-[160px] ${fehler.rabatt ? 'field-error' : ''}`}
                  inputMode="numeric"
                  placeholder="20"
                  value={prozent}
                  onChange={(e) => setProzent(e.target.value.replace(/\D/g, '').slice(0, 2))}
                />
              </Feld>
            )}
            {rabattArt === 'price' && (
              <div>
                <div className={styles.zwei}>
                  <Feld id="normalpreis" label="Normaler Preis in €">
                    <input
                      id="normalpreis"
                      className={`field ${fehler.rabatt ? 'field-error' : ''}`}
                      inputMode="decimal"
                      placeholder="12,50"
                      value={normalpreis}
                      onChange={(e) => setNormalpreis(e.target.value)}
                    />
                  </Feld>
                  <Feld id="aktionspreis" label="Angebotspreis in €">
                    <input
                      id="aktionspreis"
                      className={`field ${fehler.rabatt ? 'field-error' : ''}`}
                      inputMode="decimal"
                      placeholder="8"
                      value={aktionspreis}
                      onChange={(e) => setAktionspreis(e.target.value)}
                    />
                  </Feld>
                </div>
                {fehler.rabatt ? (
                  <p className={styles.feldFehler} role="alert">{fehler.rabatt}</p>
                ) : (
                  <p className={styles.feldHinweis}>Der normale Preis ist euer niedrigster Preis der letzten 30 Tage (§ 11 PAngV).</p>
                )}
              </div>
            )}
            {rabattArt === 'deal' && (
              <Feld id="aktion" label="Aktion" fehler={fehler.rabatt} hinweis={`Kurz und klar, höchstens 40 Zeichen (${aktion.length} / 40).`}>
                <input
                  id="aktion"
                  className={`field ${fehler.rabatt ? 'field-error' : ''}`}
                  maxLength={40}
                  placeholder="2 für 1"
                  value={aktion}
                  onChange={(e) => setAktion(e.target.value)}
                />
              </Feld>
            )}
            <p className={styles.feldHinweis}>
              Gäste rufen das Angebot in der App einmal auf und zeigen es bei euch vor – ab einer Stunde vor Beginn.
            </p>
          </div>
        </div>
      )}

      <div className={styles.abschnitt}>
        <h2>Wann?</h2>
        <div className={styles.felder}>
          <div className={styles.zwei}>
            <Feld id="start" label="Beginn" fehler={fehler.start}>
              <input
                id="start"
                type="datetime-local"
                className={`field ${fehler.start ? 'field-error' : ''}`}
                value={start}
                onChange={(e) => startAendern(e.target.value)}
              />
            </Feld>
            <Feld id="ende" label="Ende" fehler={fehler.ende}>
              <input
                id="ende"
                type="datetime-local"
                className={`field ${fehler.ende ? 'field-error' : ''}`}
                value={ende}
                min={start}
                onChange={(e) => setEnde(e.target.value)}
              />
            </Feld>
          </div>
          <Feld
            id="wiederholung"
            label="Wiederholung"
            hinweis={wiederholung === 'none' ? undefined : 'Nach dem Ende legt BeActive den nächsten Termin automatisch an – mit denselben Angaben.'}
          >
            <select id="wiederholung" className="field" value={wiederholung} onChange={(e) => setWiederholung(e.target.value as Wiederholung)}>
              {WIEDERHOLUNGEN.map((w) => (
                <option key={w.key} value={w.key}>{w.label}</option>
              ))}
            </select>
          </Feld>
          {wiederholung === 'custom' && (
            <div>
              <div className={styles.auswahl} role="group" aria-label="Wochentage">
                {WOCHENTAGE.map((w) => (
                  <button key={w.key} type="button" className={styles.chip} aria-pressed={tage.includes(w.key)} aria-label={w.lang} onClick={() => tagUmschalten(w.key)}>
                    {w.kurz}
                  </button>
                ))}
              </div>
              {fehler.tage && <p className={styles.feldFehler} role="alert">{fehler.tage}</p>}
            </div>
          )}
        </div>
      </div>

      <div className={styles.abschnitt}>
        <h2>Wo und für wie viele?</h2>
        <div className={styles.felder}>
          <Feld id="ort" label="Ort" fehler={fehler.ort} hinweis={
              termin
                ? 'Für einen anderen Ort: „Ändern“. Auch ein Platz oder Park ohne Hausnummer geht.'
                : 'Vorbelegt mit eurer Adresse. Für einen Termin woanders: „Ändern“ – auch ein Platz oder Park ohne Hausnummer geht.'
            }
          >
            <OrtFeld
              id="ort"
              ohneHausnummer
              gewaehlt={ort.anzeige}
              fehler={Boolean(fehler.ort)}
              onWahl={(o) => setOrt({ anzeige: o.anzeige, city: o.stadt || profil.city, postal_code: o.plz, latitude: o.lat, longitude: o.lng })}
              onAendern={() => setOrt({ anzeige: '', city: '', postal_code: '', latitude: null, longitude: null })}
            />
          </Feld>

          <div>
            <span className="label">Plätze</span>
            <div className={styles.auswahl} role="group" aria-label="Plätze">
              <button type="button" className={styles.chip} aria-pressed={unbegrenzt} onClick={() => setUnbegrenzt(true)}>
                Ohne Limit
              </button>
              <button type="button" className={styles.chip} aria-pressed={!unbegrenzt} onClick={() => setUnbegrenzt(false)}>
                Begrenzt
              </button>
              {!unbegrenzt && (
                <input
                  className={`field max-w-[130px] ${fehler.plaetze ? 'field-error' : ''}`}
                  inputMode="numeric"
                  aria-label="Anzahl der Plätze"
                  value={plaetze}
                  onChange={(e) => setPlaetze(e.target.value.replace(/\D/g, '').slice(0, 4))}
                />
              )}
            </div>
            {fehler.plaetze ? (
              <p className={styles.feldFehler} role="alert">{fehler.plaetze}</p>
            ) : (
              <p className={styles.feldHinweis}>Mit Limit ist bei der letzten Zusage Schluss; weitere kommen auf die Warteliste.</p>
            )}
          </div>
        </div>
      </div>

      <div className={styles.abschnitt}>
        <h2>Wer sieht es?</h2>
        <div className={styles.felder}>
          <div>
            <div className={styles.auswahl} role="group" aria-label="Wer sieht es?">
              {ZIELGRUPPEN.map((z) => (
                <button key={z.key} type="button" className={styles.chip} aria-pressed={zielgruppe === z.key} onClick={() => setZielgruppe(z.key)}>
                  {z.label}
                </button>
              ))}
            </div>
            <p className={styles.feldHinweis}>
              {ZIELGRUPPEN.find((z) => z.key === zielgruppe)?.text}
              {zielgruppe !== 'everyone' && ' Auf der Website erscheint er dann nicht.'}
              {/* Die Einladung geht nur beim Anlegen raus – wie in der App. */}
              {zielgruppe !== 'everyone' && !termin && ' Diese Leute bekommen eine Einladung aufs Handy.'}
            </p>
          </div>

          {zielgruppe === 'selected' && (
            <div>
              <label htmlFor="personen" className="label">Personen</label>
              {personenLaden ? (
                <p className={styles.feldHinweis} role="status">Lädt die bisherige Auswahl …</p>
              ) : personenFehler ? (
                <p className={styles.feldFehler} role="alert">
                  Die bisherige Auswahl ließ sich nicht laden. Bitte lad die Seite neu – vorher lässt sich die Liste
                  nicht ändern.
                </p>
              ) : (
                <>
                  {personen.length > 0 && (
                    <ul className={styles.gewaehlte} aria-label="Ausgewählte Personen">
                      {personen.map((p) => (
                        <li key={p.id}>
                          {p.name}
                          <button type="button" aria-label={`${p.name} entfernen`} onClick={() => personUmschalten(p)}>×</button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <PersonenSuche id="personen" markiert={personen.map((p) => p.id)} onKlick={personUmschalten} mitAllen />
                </>
              )}
              {fehler.zielgruppe && !personenFehler && <p className={styles.feldFehler} role="alert">{fehler.zielgruppe}</p>}
            </div>
          )}
        </div>
      </div>

      <div className={styles.abschnitt}>
        <h2>Damit man es findet</h2>
        <div className={styles.felder}>
          <div>
            <span className="label">Themen (bis zu {MAX_THEMEN})</span>
            <div className={styles.auswahl} role="group" aria-label="Themen">
              {THEMEN.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  className={styles.chip}
                  aria-pressed={themen.includes(t.slug)}
                  disabled={!themen.includes(t.slug) && themen.length >= MAX_THEMEN}
                  onClick={() => themaUmschalten(t.slug)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className={styles.feldHinweis}>Ohne Auswahl ordnet BeActive den Termin anhand des Titels selbst ein.</p>
          </div>

          <Feld id="ticket" label="Link zu Tickets oder Anmeldung" fehler={fehler.ticket} hinweis="Freiwillig.">
            <input
              id="ticket"
              className={`field ${fehler.ticket ? 'field-error' : ''}`}
              inputMode="url"
              maxLength={500}
              placeholder="https://…"
              value={ticket}
              onChange={(e) => setTicket(e.target.value)}
            />
          </Feld>

          <div>
            <span className="label">Bilder (bis zu {MAX_BILDER})</span>
            <div className={styles.bilder}>
              {bilder.map((b) => (
                <div key={b} className={styles.kachel}>
                  <Bild adresse={b} alt="Bild zum Termin" />
                  <button type="button" aria-label="Bild entfernen" onClick={() => bildEntfernen(b)}>×</button>
                </div>
              ))}
              {bilder.length < MAX_BILDER && (
                <label className={styles.kachelNeu}>
                  {bildLaedt ? 'Lädt hoch …' : '+ Bild'}
                  <input type="file" accept={ERLAUBTE_BILDER} className={styles.unsichtbar} onChange={bildWaehlen} disabled={bildLaedt} />
                </label>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className={styles.leiste}>
        <button type="submit" className="btn" disabled={speichert || bildLaedt || personenLaden}>
          {speichert ? 'Wird gespeichert …' : termin ? 'Änderungen speichern' : `${wort} veröffentlichen`}
        </button>
        {termin && !loeschFrage && (
          <button type="button" className={cx(styles.textKnopf, styles.rot)} onClick={() => setLoeschFrage(true)}>
            {wort} löschen
          </button>
        )}
        {meldung && <div className="min-w-[240px] flex-1"><Meldung art="fehler">{meldung}</Meldung></div>}
      </div>

      {termin && loeschFrage && (
        <div className="mt-6">
          <Meldung art="fehler">
            <strong>„{termin.title}“ wirklich löschen?</strong> Das lässt sich nicht rückgängig machen. Wer zugesagt
            hat, bekommt eine Absage aufs Handy.
            <span className="mt-3 flex flex-wrap gap-4">
              <button type="button" onClick={() => void loeschen()} disabled={speichert}>Ja, löschen</button>
              <button type="button" onClick={() => setLoeschFrage(false)}>Doch nicht</button>
            </span>
          </Meldung>
        </div>
      )}
    </form>
  )
}
