'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { AuthRahmen, EMAIL_MUSTER, Feld, Laedt, Meldung, anmeldeFehler } from './Bausteine'

export default function Anmelden() {
  const router = useRouter()
  const { konfiguriert, supabase, zustand, linkFehler, vergissLinkFehler } = usePortal()

  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fehler, setFehler] = useState('')
  const [unbestaetigt, setUnbestaetigt] = useState(false)
  const [mailGesendet, setMailGesendet] = useState(false)
  const [mailSendet, setMailSendet] = useState(false)

  // Wer schon angemeldet ist (oder gerade über den Link aus der
  // Bestätigungs-Mail kommt), landet direkt im Unternehmensbereich.
  useEffect(() => {
    if (zustand === 'angemeldet') router.replace('/betriebe')
  }, [zustand, router])

  if (!konfiguriert) {
    return (
      <AuthRahmen eyebrow="Für Betriebe" titel="Anmelden">
        <Meldung art="fehler">
          Der Unternehmensbereich ist gerade nicht erreichbar. Bitte versuch es später noch einmal oder schreib uns an{' '}
          <a href="mailto:partner@beactiveapp.de">partner@beactiveapp.de</a>.
        </Meldung>
      </AuthRahmen>
    )
  }
  if (zustand !== 'abgemeldet') return <Laedt />

  const absenden = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || sendet) return
    vergissLinkFehler()
    setFehler('')
    setUnbestaetigt(false)
    setMailGesendet(false)
    if (!EMAIL_MUSTER.test(email.trim()) || !passwort) {
      setFehler('Bitte gib deine E-Mail-Adresse und dein Passwort ein.')
      return
    }
    setSendet(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: passwort })
    setSendet(false)
    if (error) {
      setFehler(anmeldeFehler(error))
      setUnbestaetigt(error.code === 'email_not_confirmed')
    }
    // Bei Erfolg meldet der PortalProvider die neue Sitzung, und der Effekt
    // oben leitet weiter.
  }

  const mailErneut = async () => {
    if (!supabase || mailSendet) return
    setMailSendet(true)
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/betriebe/anmelden` },
    })
    setMailSendet(false)
    if (error) setFehler(anmeldeFehler(error))
    else setMailGesendet(true)
  }

  return (
    <AuthRahmen
      eyebrow="Für Betriebe"
      titel="Anmelden"
      text="Profil, Termine und Angebote deines Betriebs – hier im Browser, mit demselben Konto wie in der App."
      fuss={
        <>
          Noch kein Konto?{' '}
          <Link href="/betriebe/registrieren" className="font-semibold text-accent underline underline-offset-4">
            Betrieb kostenlos registrieren
          </Link>
        </>
      }
    >
      <form onSubmit={absenden} className="flex flex-col gap-5" noValidate>
        {linkFehler && !fehler && <Meldung art="fehler">{linkFehler}</Meldung>}
        {fehler && (
          <Meldung art="fehler">
            {fehler}
            {unbestaetigt && (
              <>
                {' '}Schau in dein Postfach (auch im Spam-Ordner) –{' '}
                <button type="button" onClick={mailErneut} disabled={mailSendet}>Bestätigungs-Mail noch einmal schicken</button>.
              </>
            )}
          </Meldung>
        )}
        {mailGesendet && <Meldung art="ok">Die Bestätigungs-Mail ist unterwegs an {email.trim()}.</Meldung>}

        <Feld id="email" label="E-Mail-Adresse">
          <input
            id="email"
            type="email"
            className="field"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Feld>
        <Feld id="passwort" label="Passwort">
          <input
            id="passwort"
            type="password"
            className="field"
            autoComplete="current-password"
            value={passwort}
            onChange={(e) => setPasswort(e.target.value)}
          />
        </Feld>

        <button type="submit" className="btn w-full" disabled={sendet}>
          {sendet ? 'Wird angemeldet …' : 'Anmelden'}
        </button>
        <p className="m-0 text-center text-sm">
          <Link href="/betriebe/passwort" className="text-ink-soft underline underline-offset-4 hover:text-ink">
            Passwort vergessen?
          </Link>
        </p>
      </form>
    </AuthRahmen>
  )
}
