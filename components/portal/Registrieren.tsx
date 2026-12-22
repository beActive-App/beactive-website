'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { AuthRahmen, EMAIL_MUSTER, Feld, Laedt, MIN_PASSWORT, Meldung, anmeldeFehler } from './Bausteine'
import styles from './Portal.module.css'

/** Der Betriebsname aus der Registrierung wird bis zum ersten Speichern des
 *  Profils im Browser aufgehoben – das Konto selbst kennt ihn noch nicht. */
export const ENTWURF_NAME = 'beactive-betriebe-name'

type Fehler = Partial<Record<'name' | 'email' | 'passwort' | 'wiederholung' | 'zustimmung', string>>

export default function Registrieren() {
  const router = useRouter()
  const { konfiguriert, supabase, zustand } = usePortal()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [wiederholung, setWiederholung] = useState('')
  const [agb, setAgb] = useState(false)
  const [datenschutz, setDatenschutz] = useState(false)
  const [fehler, setFehler] = useState<Fehler>({})
  const [meldung, setMeldung] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fertig, setFertig] = useState(false)

  useEffect(() => {
    if (zustand === 'angemeldet') router.replace('/betriebe')
  }, [zustand, router])

  if (!konfiguriert) {
    return (
      <AuthRahmen eyebrow="Für Betriebe" titel="Registrieren">
        <Meldung art="fehler">
          Die Registrierung ist gerade nicht erreichbar. Schreib uns an{' '}
          <a href="mailto:partner@beactiveapp.de">partner@beactiveapp.de</a> – wir legen das Konto dann mit euch an.
        </Meldung>
      </AuthRahmen>
    )
  }
  if (zustand !== 'abgemeldet') return <Laedt />

  if (fertig) {
    return (
      <AuthRahmen eyebrow="Fast geschafft" titel="Bitte bestätige deine E-Mail">
        <div className="flex flex-col gap-4 text-[15.5px] leading-relaxed text-ink-soft">
          <p className="m-0">
            Wir haben eine Mail an <strong className="text-ink">{email.trim()}</strong> geschickt. Klick auf den Link
            darin – danach kannst du dich anmelden und das Profil von{' '}
            <strong className="text-ink">{name.trim()}</strong> ausfüllen.
          </p>
          <p className="m-0">Nichts angekommen? Schau im Spam-Ordner nach. Der Link ist eine Stunde gültig.</p>
          <Link href="/betriebe/anmelden" className="btn mt-2 w-full">Zur Anmeldung</Link>
        </div>
      </AuthRahmen>
    )
  }

  const absenden = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || sendet) return
    setMeldung('')

    const f: Fehler = {}
    if (name.trim().length < 2) f.name = 'Wie heißt euer Betrieb?'
    if (!EMAIL_MUSTER.test(email.trim())) f.email = 'Bitte gib eine gültige E-Mail-Adresse ein.'
    if (passwort.length < MIN_PASSWORT) f.passwort = `Mindestens ${MIN_PASSWORT} Zeichen.`
    if (wiederholung !== passwort) f.wiederholung = 'Die beiden Passwörter stimmen nicht überein.'
    if (!agb || !datenschutz) f.zustimmung = 'Ohne Zustimmung zu AGB und Datenschutzerklärung geht es nicht.'
    setFehler(f)
    if (Object.keys(f).length > 0) return

    setSendet(true)
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password: passwort,
      options: { emailRedirectTo: `${window.location.origin}/betriebe/anmelden` },
    })
    setSendet(false)

    if (error) {
      setMeldung(anmeldeFehler(error))
      return
    }
    // Gibt es die Adresse schon, verrät Supabase das nicht mit einem Fehler,
    // sondern liefert ein Konto ohne Anmeldewege zurück.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setMeldung('Zu dieser E-Mail-Adresse gibt es schon ein Konto. Melde dich damit an – oder setz das Passwort zurück.')
      return
    }

    try {
      window.localStorage.setItem(ENTWURF_NAME, name.trim())
    } catch {
      // Privater Modus ohne Speicher: Dann wird der Name eben später getippt.
    }
    // Ist die Bestätigung per E-Mail abgeschaltet, gibt es sofort eine
    // Sitzung, und der Effekt oben leitet weiter.
    if (!data.session) setFertig(true)
  }

  return (
    <AuthRahmen
      eyebrow="Für Betriebe"
      titel="Betrieb registrieren"
      text="Kostenlos, ohne Vertrag. In ein paar Minuten steht euer Profil, und ihr könnt Termine und Angebote einstellen."
      fuss={
        <>
          Schon ein Konto?{' '}
          <Link href="/betriebe/anmelden" className="font-semibold text-accent underline underline-offset-4">
            Anmelden
          </Link>
        </>
      }
    >
      <form onSubmit={absenden} className="flex flex-col gap-5" noValidate>
        {meldung && <Meldung art="fehler">{meldung}</Meldung>}

        <Feld id="name" label="Name des Betriebs" fehler={fehler.name}>
          <input
            id="name"
            className={`field ${fehler.name ? 'field-error' : ''}`}
            autoComplete="organization"
            maxLength={80}
            placeholder="Café Beispiel"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={Boolean(fehler.name)}
          />
        </Feld>
        <Feld id="email" label="E-Mail-Adresse" fehler={fehler.email} hinweis="Damit meldet ihr euch an – im Browser und in der App.">
          <input
            id="email"
            type="email"
            className={`field ${fehler.email ? 'field-error' : ''}`}
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fehler.email)}
          />
        </Feld>
        <Feld id="passwort" label="Passwort" fehler={fehler.passwort} hinweis={`Mindestens ${MIN_PASSWORT} Zeichen.`}>
          <input
            id="passwort"
            type="password"
            className={`field ${fehler.passwort ? 'field-error' : ''}`}
            autoComplete="new-password"
            value={passwort}
            onChange={(e) => setPasswort(e.target.value)}
            aria-invalid={Boolean(fehler.passwort)}
          />
        </Feld>
        <Feld id="wiederholung" label="Passwort wiederholen" fehler={fehler.wiederholung}>
          <input
            id="wiederholung"
            type="password"
            className={`field ${fehler.wiederholung ? 'field-error' : ''}`}
            autoComplete="new-password"
            value={wiederholung}
            onChange={(e) => setWiederholung(e.target.value)}
            aria-invalid={Boolean(fehler.wiederholung)}
          />
        </Feld>

        <div className="flex flex-col gap-3">
          <label className={styles.haken}>
            <input type="checkbox" checked={agb} onChange={(e) => setAgb(e.target.checked)} />
            <span>
              Ich akzeptiere die <Link href="/agb" target="_blank">AGB</Link>.
            </span>
          </label>
          <label className={styles.haken}>
            <input type="checkbox" checked={datenschutz} onChange={(e) => setDatenschutz(e.target.checked)} />
            <span>
              Ich habe die <Link href="/datenschutz" target="_blank">Datenschutzerklärung</Link> gelesen.
            </span>
          </label>
          {fehler.zustimmung && <p className={styles.feldFehler} role="alert">{fehler.zustimmung}</p>}
        </div>

        <button type="submit" className="btn w-full" disabled={sendet}>
          {sendet ? 'Konto wird angelegt …' : 'Konto anlegen'}
        </button>
        <p className="m-0 text-[13px] leading-relaxed text-ink-soft">
          Dieses Konto ist für Betriebe. Privat nutzt du beActive in der App.
        </p>
      </form>
    </AuthRahmen>
  )
}
