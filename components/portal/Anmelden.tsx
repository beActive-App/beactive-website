'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { AuthRahmen, EMAIL_MUSTER, Feld, Laedt, Meldung, anmeldeFehler } from './Bausteine'
import styles from './Portal.module.css'
import { kontoName } from '@/lib/portal/tresor'
import { KontoLogo } from './KontoWechsler'

/**
 * Die Anmelde-Maske. Mit `weiteres` ist schon jemand angemeldet und es kommt
 * ein zweites Konto dazu: Das bisherige bleibt angemeldet und wandert in die
 * Konten-Auswahl (wie „Konto hinzufügen“ in der App).
 */
export default function Anmelden({ weiteres = false }: { weiteres?: boolean }) {
  const router = useRouter()
  const { konfiguriert, supabase, zustand, session, konten, wechsleKonto, weiteresKontoAnmelden, wechselt, linkFehler, vergissLinkFehler } =
    usePortal()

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
    if (zustand === 'angemeldet' && !weiteres) router.replace('/betriebe')
    // Ein „weiteres“ Konto gibt es nur, wenn schon eins angemeldet ist.
    if (zustand === 'abgemeldet' && weiteres) router.replace('/betriebe/anmelden')
  }, [zustand, weiteres, router])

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
  if (zustand !== (weiteres ? 'angemeldet' : 'abgemeldet')) return <Laedt />

  const aktives = konten.find((k) => k.userId === session?.user.id)

  // Gemerktes Konto ohne Passwort fortsetzen (nur auf der normalen
  // Anmelde-Seite, wenn gerade niemand angemeldet ist).
  const weiterAls = async (userId: string) => {
    setFehler('')
    const text = await wechsleKonto(userId)
    if (text) setFehler(text)
    // Bei Erfolg leitet der Effekt oben weiter.
  }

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
    if (weiteres && session?.user.email?.toLowerCase() === email.trim().toLowerCase()) {
      setFehler('Mit diesem Konto bist du gerade angemeldet.')
      return
    }
    setSendet(true)
    // Scheitert die Anmeldung, ändert sich nichts: Das bisherige Konto
    // bleibt aktiv – ein Tippfehler im Passwort kostet nur einen zweiten Versuch.
    const { error, text } = weiteres
      ? await weiteresKontoAnmelden(email, passwort)
      : { ...(await supabase.auth.signInWithPassword({ email: email.trim(), password: passwort })), text: '' }
    setSendet(false)
    if (text) {
      setFehler(text)
      return
    }
    if (error) {
      setFehler(anmeldeFehler(error))
      setUnbestaetigt(error.code === 'email_not_confirmed')
      return
    }
    // Bei Erfolg meldet der PortalProvider die neue Sitzung und merkt sie
    // sich. Auf der normalen Seite leitet der Effekt oben weiter.
    if (weiteres) router.replace('/betriebe')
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
      titel={weiteres ? 'Weiteres Konto anmelden' : 'Anmelden'}
      text={
        weiteres
          ? `${aktives ? `„${kontoName(aktives)}“` : 'Dein jetziges Konto'} bleibt angemeldet. Das Passwort brauchst du nur dieses eine Mal – danach wechselst du mit einem Klick.`
          : 'Profil, Termine und Angebote deines Betriebs – hier im Browser, mit demselben Konto wie in der App.'
      }
      fuss={
        weiteres ? (
          <Link href="/betriebe/konto" className="font-semibold text-accent underline underline-offset-4">
            Abbrechen und zurück
          </Link>
        ) : (
          <>
            Noch kein Konto?{' '}
            <Link href="/betriebe/registrieren" className="font-semibold text-accent underline underline-offset-4">
              Betrieb kostenlos registrieren
            </Link>
          </>
        )
      }
    >
      <form onSubmit={absenden} className="flex flex-col gap-5" noValidate>
        {!weiteres && konten.length > 0 && (
          <div>
            <p className="label m-0">In diesem Browser angemeldet</p>
            <ul className={styles.kontenListe}>
              {konten.map((k) => (
                <li key={k.userId}>
                  <button type="button" className={styles.kontoWahl} style={{ width: '100%' }} onClick={() => void weiterAls(k.userId)} disabled={wechselt}>
                    <KontoLogo konto={k} />
                    <span className={styles.kontoText}>
                      <strong>Weiter als {kontoName(k)}</strong>
                      {k.name.trim() && k.email && <span>{k.email}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className={styles.feldHinweis}>Oder mit einem anderen Konto anmelden:</p>
          </div>
        )}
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
          {sendet ? 'Wird angemeldet …' : weiteres ? 'Anmelden und hinzufügen' : 'Anmelden'}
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
