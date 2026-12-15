'use client'

// Profil des Betriebs bearbeiten. Schreibt in die Tabelle `profiles` –
// dieselben Spalten, die auch die App füllt. Beim allerersten Speichern
// wird aus dem neuen Konto ein Unternehmenskonto (`account_type`).

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { usePortal } from './PortalProvider'
import { Bild, Feld, Meldung } from './Bausteine'
import OrtFeld from './OrtFeld'
import { ENTWURF_NAME } from './Registrieren'
import styles from './Portal.module.css'
import { ERLAUBTE_BILDER, ladeBetriebsfotoHoch, ladeLogoHoch, loescheBild } from '@/lib/portal/bilder'
import {
  MAX_BETRIEBSFOTOS,
  PROFIL_SPALTEN,
  WOCHENTAGE,
  adresszeile,
  alleGeschlossen,
  oeffnungszeitenText,
  profilIstLeer,
  tagVon,
  type OeffnungsWoche,
  type Profil,
  type Wochentag,
} from '@/lib/portal/typen'

type Fehler = Partial<Record<'name' | 'beschreibung' | 'adresse' | 'website' | 'instagram' | 'reservierung' | 'zeiten', string>>

function entwurfName(): string {
  try {
    return window.localStorage.getItem(ENTWURF_NAME) ?? ''
  } catch {
    return ''
  }
}

/** „beispiel.de“ → „https://beispiel.de“; leer bleibt leer. */
function alsLink(text: string): string {
  const t = text.trim()
  if (!t) return ''
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

function istLink(text: string): boolean {
  try {
    const u = new URL(text)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.')
  } catch {
    return false
  }
}

/** „@cafe“ oder „instagram.com/cafe/“ → „cafe“ */
function instagramName(text: string): string {
  return text
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?].*$/, '')
}

export default function ProfilFormular({ profil }: { profil: Profil | null }) {
  const router = useRouter()
  const { supabase, session, setProfil } = usePortal()
  const neu = profil === null || profilIstLeer(profil)

  const [name, setName] = useState(() => profil?.full_name || entwurfName())
  const [beschreibung, setBeschreibung] = useState(profil?.description ?? '')
  const [ort, setOrt] = useState({
    address: profil?.address ?? '',
    postal_code: profil?.postal_code ?? '',
    city: profil?.city ?? '',
    latitude: profil?.latitude ?? null,
    longitude: profil?.longitude ?? null,
  })
  const [woche, setWoche] = useState<OeffnungsWoche>(() => {
    const start: OeffnungsWoche = {}
    for (const w of WOCHENTAGE) start[w.key] = tagVon(profil?.opening_hours_json ?? {}, w.key)
    return start
  })
  const [website, setWebsite] = useState(profil?.website ?? '')
  const [instagram, setInstagram] = useState(profil?.instagram_handle ?? '')
  const [reservierung, setReservierung] = useState(profil?.reservation_url ?? '')
  const [logo, setLogo] = useState(profil?.avatar_url ?? '')
  const [logoLaedt, setLogoLaedt] = useState(false)
  const [fotos, setFotos] = useState<string[]>(profil?.business_images ?? [])
  const [fotoLaedt, setFotoLaedt] = useState(false)
  // Fotos, die in dieser Sitzung hochgeladen, aber noch nicht gespeichert wurden.
  const [neueFotos, setNeueFotos] = useState<string[]>([])

  const [fehler, setFehler] = useState<Fehler>({})
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)
  const [speichert, setSpeichert] = useState(false)

  const userId = session?.user.id
  // Adresse gilt als gewählt, wenn Koordinaten da sind – oder wenn ein
  // älteres Profil nur eine Stadt hat (dann bleibt sie erhalten).
  const ortZeile = ort.latitude !== null || ort.city ? adresszeile(ort) : ''

  const setzeTag = (tag: Wochentag, teil: Partial<{ closed: boolean; open: string; close: string }>) =>
    setWoche((w) => ({ ...w, [tag]: { ...tagVon(w, tag), ...teil } }))

  const logoWaehlen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0]
    e.target.value = ''
    if (!datei || !supabase || !userId) return
    setLogoLaedt(true)
    setMeldung(null)
    try {
      const neuesLogo = await ladeLogoHoch(supabase, userId, datei)
      // Ein Logo, das hochgeladen, aber nie gespeichert wurde, wird nicht mehr gebraucht.
      if (logo && logo !== (profil?.avatar_url ?? '')) void loescheBild(supabase, logo)
      setLogo(neuesLogo)
    } catch {
      setMeldung({ art: 'fehler', text: 'Das Logo ließ sich nicht hochladen. Erlaubt sind JPG, PNG und WebP bis 5 MB.' })
    }
    setLogoLaedt(false)
  }

  // Mehrere Fotos auf einmal: nacheinander hochladen, bis die Galerie voll ist.
  const fotosWaehlen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const dateien = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (dateien.length === 0 || !supabase || !userId) return
    setFotoLaedt(true)
    setMeldung(null)
    let frei = MAX_BETRIEBSFOTOS - fotos.length
    let fehlgeschlagen = 0
    for (const datei of dateien) {
      if (frei <= 0) break
      try {
        const adresse = await ladeBetriebsfotoHoch(supabase, userId, datei)
        setFotos((f) => [...f, adresse])
        setNeueFotos((f) => [...f, adresse])
        frei -= 1
      } catch {
        fehlgeschlagen += 1
      }
    }
    if (fehlgeschlagen > 0) {
      setMeldung({ art: 'fehler', text: 'Mindestens ein Foto ließ sich nicht hochladen. Erlaubt sind JPG, PNG und WebP bis 10 MB.' })
    }
    setFotoLaedt(false)
  }

  const fotoEntfernen = (adresse: string) => {
    setFotos((alle) => alle.filter((x) => x !== adresse))
    // Ein Foto, das noch nie gespeichert war, kann gleich aus dem Speicher
    // weg. Schon gespeicherte bleiben liegen, bis das Profil gespeichert ist –
    // sonst würde die App ein Foto zeigen wollen, das es nicht mehr gibt.
    if (supabase && neueFotos.includes(adresse)) {
      setNeueFotos((f) => f.filter((x) => x !== adresse))
      void loescheBild(supabase, adresse)
    }
  }

  const speichern = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || !userId || speichert) return
    setMeldung(null)

    const link = alsLink(website)
    const reservierungsLink = alsLink(reservierung)
    const insta = instagramName(instagram)

    const f: Fehler = {}
    if (name.trim().length < 2) f.name = 'Bitte gib den Namen eures Betriebs ein.'
    if (!beschreibung.trim()) f.beschreibung = 'Ein, zwei Sätze reichen: Was gibt es bei euch?'
    if (ort.city.trim().length < 2) f.adresse = 'Bitte such eure Adresse und wähl einen Vorschlag aus.'
    if (link && !istLink(link)) f.website = 'Das sieht nicht nach einer Web-Adresse aus.'
    if (link.length > 300) f.website = 'Die Adresse ist zu lang (höchstens 300 Zeichen).'
    if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) f.instagram = 'Nur den Namen, z. B. „cafe.beispiel“.'
    if (reservierungsLink && !istLink(reservierungsLink)) f.reservierung = 'Das sieht nicht nach einer Web-Adresse aus.'
    if (reservierungsLink.length > 300) f.reservierung = 'Die Adresse ist zu lang (höchstens 300 Zeichen).'
    for (const w of WOCHENTAGE) {
      const t = tagVon(woche, w.key)
      if (!t.closed && (!t.open || !t.close)) f.zeiten = `Bitte beide Zeiten für ${w.lang} eintragen.`
    }
    setFehler(f)
    if (Object.keys(f).length > 0) {
      setMeldung({ art: 'fehler', text: 'Da fehlt noch etwas – schau bei den rot markierten Feldern.' })
      return
    }

    const daten: Record<string, unknown> = {
      full_name: name.trim().replace(/\s+/g, ' '),
      description: beschreibung.trim(),
      address: ort.address.trim(),
      postal_code: ort.postal_code.trim(),
      city: ort.city.trim(),
      latitude: ort.latitude,
      longitude: ort.longitude,
      website: link,
      instagram_handle: insta,
      reservation_url: reservierungsLink || null,
      avatar_url: logo,
      business_images: fotos,
    }
    // Öffnungszeiten: Sind alle Tage zu und war vorher nichts hinterlegt,
    // bleibt das Feld unberührt (ältere Profile haben dort manchmal nur Text).
    const zu = alleGeschlossen(woche)
    const hatteZeiten = Object.keys(profil?.opening_hours_json ?? {}).length > 0
    if (!zu) {
      daten.opening_hours_json = woche
      daten.opening_hours = oeffnungszeitenText(woche)
    } else if (hatteZeiten) {
      daten.opening_hours_json = {}
      daten.opening_hours = ''
    }
    // Nur beim ersten Speichern: Aus dem neuen Konto wird ein
    // Unternehmenskonto. Danach lässt die Datenbank den Wechsel nicht mehr zu.
    if (neu) daten.account_type = 'business'

    setSpeichert(true)
    let { data, error } = await supabase.from('profiles').update(daten).eq('id', userId).select(PROFIL_SPALTEN).maybeSingle()
    if (!error && !data) {
      // Sollte die Profil-Zeile fehlen (legt die Datenbank sonst bei der
      // Registrierung selbst an), wird sie hier angelegt.
      ;({ data, error } = await supabase
        .from('profiles')
        .insert({ id: userId, email: session?.user.email ?? '', ...daten })
        .select(PROFIL_SPALTEN)
        .maybeSingle())
    }
    setSpeichert(false)

    if (error || !data) {
      setMeldung({ art: 'fehler', text: 'Das Speichern hat nicht geklappt. Bitte probier es noch einmal.' })
      return
    }

    const gespeichert = data as unknown as Profil
    setNeueFotos([])
    const altesLogo = profil?.avatar_url ?? ''
    setProfil(gespeichert)
    if (altesLogo && altesLogo !== gespeichert.avatar_url) void loescheBild(supabase, altesLogo)
    // Fotos, die aus der Galerie genommen wurden, auch aus dem Speicher räumen.
    for (const alt of profil?.business_images ?? []) {
      if (!(gespeichert.business_images ?? []).includes(alt)) void loescheBild(supabase, alt)
    }
    // Automatische Öffnungszeiten-Einträge an die neuen Zeiten anpassen
    // (dieselbe Datenbank-Funktion ruft die App nach dem Speichern auf). Wer
    // bei einem verschobenen Eintrag zugesagt hat, bekommt eine Push-Nachricht.
    void supabase.rpc('sync_business_event_times').then(
      ({ data: abgleich }) => {
        const verschoben = ((abgleich ?? []) as Array<{ event_id: string; status: string }>)
          .filter((z) => z.status === 'retimed')
          .map((z) => z.event_id)
        if (verschoben.length === 0) return
        void supabase.functions
          .invoke('send-event-times-changed-notification', { body: { event_ids: verschoben } })
          .then(() => undefined, () => undefined)
      },
      () => undefined,
    )
    try {
      window.localStorage.removeItem(ENTWURF_NAME)
    } catch {
      // egal
    }

    if (neu) router.push('/betriebe')
    else setMeldung({ art: 'ok', text: 'Gespeichert. Die Änderungen sind sofort in der App zu sehen.' })
  }

  return (
    <form onSubmit={speichern} noValidate>
      {neu && (
        <div className="mb-8">
          <Meldung>
            <strong>Willkommen!</strong> Füll einmal euer Profil aus – das sehen die Leute in der App, wenn sie auf
            euren Betrieb tippen. Mit dem Speichern wird dieses Konto ein Unternehmenskonto.
          </Meldung>
        </div>
      )}

      <div className={styles.abschnitt}>
        <h2>Euer Betrieb</h2>
        <div className={styles.felder}>
          <div className="flex items-center gap-5">
            <div className={styles.logo}>
              {logo ? <Bild adresse={logo} alt="Logo" /> : (name.trim()[0] ?? '?').toUpperCase()}
            </div>
            <div>
              <label className="btn-ghost cursor-pointer">
                {logoLaedt ? 'Lädt hoch …' : logo ? 'Logo ersetzen' : 'Logo hochladen'}
                <input type="file" accept={ERLAUBTE_BILDER} className={styles.unsichtbar} onChange={logoWaehlen} disabled={logoLaedt} />
              </label>
              <p className={styles.feldHinweis}>Quadratisch sieht am besten aus. JPG, PNG oder WebP.</p>
            </div>
          </div>

          <Feld id="name" label="Name des Betriebs" fehler={fehler.name}>
            <input
              id="name"
              className={`field ${fehler.name ? 'field-error' : ''}`}
              maxLength={80}
              autoComplete="organization"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={Boolean(fehler.name)}
            />
          </Feld>
          <Feld id="beschreibung" label="Beschreibung" fehler={fehler.beschreibung} hinweis={`${beschreibung.length} / 2000 Zeichen`}>
            <textarea
              id="beschreibung"
              className={`field resize-y ${fehler.beschreibung ? 'field-error' : ''}`}
              rows={5}
              maxLength={2000}
              placeholder="Was gibt es bei euch? Was macht euch aus?"
              value={beschreibung}
              onChange={(e) => setBeschreibung(e.target.value)}
              aria-invalid={Boolean(fehler.beschreibung)}
            />
          </Feld>
          <Feld
            id="adresse"
            label="Adresse"
            fehler={fehler.adresse}
            hinweis="Tippen, dann einen Vorschlag auswählen. Die Adresse wird bei neuen Terminen als Ort vorbelegt."
          >
            <OrtFeld
              id="adresse"
              gewaehlt={ortZeile}
              fehler={Boolean(fehler.adresse)}
              onWahl={(o) => setOrt({ address: o.strasse, postal_code: o.plz, city: o.stadt, latitude: o.lat, longitude: o.lng })}
              onAendern={() => setOrt({ address: '', postal_code: '', city: '', latitude: null, longitude: null })}
            />
          </Feld>
        </div>
      </div>

      <div className={styles.abschnitt}>
        <h2>Öffnungszeiten</h2>
        <p className={styles.text}>Stehen im Profil. Tage ohne Haken gelten als geschlossen.</p>
        <div className={styles.zeiten}>
          {WOCHENTAGE.map((w) => {
            const t = tagVon(woche, w.key)
            return (
              <div key={w.key} className={styles.zeitenZeile}>
                <span className={styles.zeitenTag}>{w.lang}</span>
                <div className={styles.zeitenRechts}>
                  <label>
                    <input type="checkbox" checked={!t.closed} onChange={(e) => setzeTag(w.key, { closed: !e.target.checked })} />
                    geöffnet
                  </label>
                  {!t.closed && (
                    <>
                      <input
                        type="time"
                        className="field"
                        aria-label={`${w.lang}: geöffnet ab`}
                        value={t.open}
                        onChange={(e) => setzeTag(w.key, { open: e.target.value })}
                      />
                      <span className="text-ink-soft">bis</span>
                      <input
                        type="time"
                        className="field"
                        aria-label={`${w.lang}: geöffnet bis`}
                        value={t.close}
                        onChange={(e) => setzeTag(w.key, { close: e.target.value })}
                      />
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {fehler.zeiten && <p className={styles.feldFehler} role="alert">{fehler.zeiten}</p>}
        {!alleGeschlossen(woche) && <p className={styles.feldHinweis}>So steht es im Profil: {oeffnungszeitenText(woche)}</p>}
        {!neu && (
          <p className={styles.feldHinweis}>
            {profil?.auto_post_during_hours
              ? 'Eure Öffnungszeiten erscheinen automatisch als Einträge in der App. Die passen sich beim Speichern an die neuen Zeiten an. '
              : 'Auf Wunsch erscheinen eure Öffnungszeiten automatisch als Einträge in der App („… hat geöffnet“). '}
            <Link href="/betriebe/automatik" className="text-accent underline underline-offset-4">
              Automatische Einträge einstellen
            </Link>
          </p>
        )}
      </div>

      <div className={styles.abschnitt}>
        <h2>Fotos von eurem Betrieb</h2>
        <p className={styles.text}>
          Erscheinen als Galerie in eurem Profil in der App – der Raum, die Theke, das Essen. Bis zu {MAX_BETRIEBSFOTOS} Fotos.
        </p>
        <div className={styles.bilder}>
          {fotos.map((f, i) => (
            <div key={f} className={styles.kachel}>
              <Bild adresse={f} alt={`Foto ${i + 1} vom Betrieb`} />
              <button type="button" aria-label={`Foto ${i + 1} entfernen`} onClick={() => fotoEntfernen(f)}>×</button>
            </div>
          ))}
          {fotos.length < MAX_BETRIEBSFOTOS && (
            <label className={styles.kachelNeu}>
              {fotoLaedt ? 'Lädt hoch …' : '+ Fotos'}
              <input type="file" accept={ERLAUBTE_BILDER} multiple className={styles.unsichtbar} onChange={fotosWaehlen} disabled={fotoLaedt} />
            </label>
          )}
        </div>
        <p className={styles.feldHinweis}>Übernommen werden die Fotos erst mit „Änderungen speichern“.</p>
      </div>

      <div className={styles.abschnitt}>
        <h2>Links</h2>
        <p className={styles.text}>Alles freiwillig.</p>
        <div className={styles.felder}>
          <div className={styles.zwei}>
            <Feld id="website" label="Website" fehler={fehler.website}>
              <input
                id="website"
                className={`field ${fehler.website ? 'field-error' : ''}`}
                inputMode="url"
                autoComplete="url"
                placeholder="cafe-beispiel.de"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </Feld>
            <Feld id="instagram" label="Instagram" fehler={fehler.instagram}>
              <input
                id="instagram"
                className={`field ${fehler.instagram ? 'field-error' : ''}`}
                placeholder="cafe.beispiel"
                autoCapitalize="none"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
              />
            </Feld>
          </div>
          <Feld
            id="reservierung"
            label="Link zum Reservieren"
            fehler={fehler.reservierung}
            hinweis="Falls man bei euch online einen Tisch oder Platz buchen kann."
          >
            <input
              id="reservierung"
              className={`field ${fehler.reservierung ? 'field-error' : ''}`}
              inputMode="url"
              placeholder="https://…"
              value={reservierung}
              onChange={(e) => setReservierung(e.target.value)}
            />
          </Feld>
        </div>
      </div>

      <div className={styles.leiste}>
        <button type="submit" className="btn" disabled={speichert || logoLaedt || fotoLaedt}>
          {speichert ? 'Wird gespeichert …' : neu ? 'Profil speichern und weiter' : 'Änderungen speichern'}
        </button>
        {meldung && <div className="min-w-[240px] flex-1"><Meldung art={meldung.art}>{meldung.text}</Meldung></div>}
      </div>
    </form>
  )
}
