'use client'

// Eine Seite, zwei Aufgaben:
//  – abgemeldet: Link zum Zurücksetzen anfordern,
//  – angemeldet (auch direkt nach dem Klick auf diesen Link, der einen
//    kurz anmeldet): neues Passwort festlegen.
//
// Sonderfall: Der Link aus der Mail war abgelaufen, aber in diesem Browser
// ist noch ein Konto angemeldet – womöglich ein anderes als das, für das
// der Link gedacht war. Dann darf hier nicht einfach „Neues Passwort“
// stehen, sonst ändert man das Passwort des falschen Kontos.

import Link from 'next/link'
import { useState } from 'react'
import { usePortal } from './PortalProvider'
import { AuthRahmen, EMAIL_MUSTER, Feld, Laedt, MIN_PASSWORT, Meldung, anmeldeFehler } from './Bausteine'

export default function Passwort() {
  const { konfiguriert, supabase, zustand, session, linkFehler, vergissLinkFehler } = usePortal()

  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [wiederholung, setWiederholung] = useState('')
  const [fehler, setFehler] = useState('')
  const [sendet, setSendet] = useState(false)
  const [fertig, setFertig] = useState<'' | 'mail' | 'gespeichert'>('')

  if (!konfiguriert) {
    return (
      <AuthRahmen eyebrow="Für Betriebe" titel="Passwort">
        <Meldung art="fehler">Das geht gerade nicht. Bitte versuch es später noch einmal.</Meldung>
      </AuthRahmen>
    )
  }
  if (zustand === 'laedt') return <Laedt />

  const angemeldet = zustand === 'angemeldet'
  const kontoEmail = session?.user.email ?? ''

  const anfordern = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase || sendet) return
    // Angemeldet bleibt der Link-Fehler stehen, bis die Mail wirklich
    // unterwegs ist – sonst spränge die Seite bei einem Tippfehler zum
    // Formular „Neues Passwort“ für das angemeldete Konto.
    if (!angemeldet) vergissLinkFehler()
    setFehler('')
    if (!EMAIL_MUSTER.test(email.trim())) return setFehler('Bitte gib deine E-Mail-Adresse ein.')
    setSendet(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/betriebe/passwort`,
    })
    setSendet(false)
    if (error) setFehler(anmeldeFehler(error))
    else setFertig('mail')
  }

  // ── Mail ist unterwegs (abgemeldet oder nach einem abgelaufenen Link) ──
  if (fertig === 'mail') {
    return (
      <AuthRahmen eyebrow="Unterwegs" titel="Schau in dein Postfach">
        <div className="flex flex-col gap-4 text-[15.5px] leading-relaxed text-ink-soft">
          <p className="m-0">
            Wenn es zu <strong className="text-ink">{email.trim()}</strong> ein Konto gibt, ist jetzt eine Mail mit
            einem Link unterwegs. Über den Link legst du ein neues Passwort fest.
          </p>
          <p className="m-0">Nichts angekommen? Schau im Spam-Ordner nach. Der Link ist eine Stunde gültig.</p>
          {angemeldet ? (
            <Link href="/betriebe" className="btn-ghost w-full">Zum Unternehmensbereich</Link>
          ) : (
            <Link href="/betriebe/anmelden" className="btn-ghost w-full">Zur Anmeldung</Link>
          )}
        </div>
      </AuthRahmen>
    )
  }

  // ── Angemeldet, aber der Link aus der Mail hat nicht funktioniert ────
  // Kein Passwort-Formular: Der Link kann für ein anderes Konto gewesen
  // sein als das, das hier gerade angemeldet ist.
  if (angemeldet && linkFehler) {
    return (
      <AuthRahmen
        eyebrow="Für Betriebe"
        titel="Link abgelaufen"
        fuss={<Link href="/betriebe" className="underline underline-offset-4 hover:text-ink">Zum Unternehmensbereich</Link>}
      >
        <div className="flex flex-col gap-5">
          <Meldung art="fehler">{linkFehler}</Meldung>
          <p className="m-0 text-[15.5px] leading-relaxed text-ink-soft">
            Es wurde kein Passwort geändert. In diesem Browser ist gerade{' '}
            <strong className="text-ink break-all">{kontoEmail}</strong> angemeldet – das muss nicht das Konto sein,
            für das der Link gedacht war.
          </p>
          <form onSubmit={anfordern} className="flex flex-col gap-5" noValidate>
            {fehler && <Meldung art="fehler">{fehler}</Meldung>}
            <Feld id="email" label="E-Mail-Adresse" hinweis="Die Adresse des Kontos, dessen Passwort du neu festlegen möchtest.">
              <input id="email" type="email" className="field" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Feld>
            <button type="submit" className="btn w-full" disabled={sendet}>
              {sendet ? 'Wird gesendet …' : 'Neuen Link schicken'}
            </button>
          </form>
          <button
            type="button"
            className="btn-ghost w-full"
            disabled={sendet}
            onClick={() => {
              setFehler('')
              vergissLinkFehler()
            }}
          >
            Stattdessen das Passwort von {kontoEmail} ändern
          </button>
        </div>
      </AuthRahmen>
    )
  }

  // ── Angemeldet: neues Passwort festlegen ────────────────────────────
  if (angemeldet) {
    if (fertig === 'gespeichert') {
      return (
        <AuthRahmen eyebrow="Erledigt" titel="Passwort geändert">
          <div className="flex flex-col gap-4 text-[15.5px] leading-relaxed text-ink-soft">
            <p className="m-0">
              Das neue Passwort für <strong className="text-ink break-all">{kontoEmail}</strong> gilt ab sofort – auch
              in der App.
            </p>
            <Link href="/betriebe" className="btn w-full">Zum Unternehmensbereich</Link>
          </div>
        </AuthRahmen>
      )
    }

    const speichern = async (e: React.FormEvent) => {
      e.preventDefault()
      if (!supabase || sendet) return
      setFehler('')
      if (passwort.length < MIN_PASSWORT) return setFehler(`Das Passwort braucht mindestens ${MIN_PASSWORT} Zeichen.`)
      if (passwort !== wiederholung) return setFehler('Die beiden Passwörter stimmen nicht überein.')
      setSendet(true)
      const { error } = await supabase.auth.updateUser({ password: passwort })
      setSendet(false)
      if (error) setFehler(anmeldeFehler(error))
      else setFertig('gespeichert')
    }

    return (
      <AuthRahmen
        eyebrow="Für Betriebe"
        titel="Neues Passwort"
        fuss={<Link href="/betriebe/konto" className="underline underline-offset-4 hover:text-ink">Zurück zum Konto</Link>}
      >
        <form onSubmit={speichern} className="flex flex-col gap-5" noValidate>
          {/* Bewusst im Kasten direkt über den Feldern: Wer mehrere Konten
              hat, soll nicht übersehen, welches er gerade ändert. */}
          <Meldung>
            Du änderst das Passwort für das Konto <strong className="text-ink break-all">{kontoEmail}</strong>.
          </Meldung>
          {fehler && <Meldung art="fehler">{fehler}</Meldung>}
          <Feld id="passwort" label="Neues Passwort" hinweis={`Mindestens ${MIN_PASSWORT} Zeichen.`}>
            <input id="passwort" type="password" className="field" autoComplete="new-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} />
          </Feld>
          <Feld id="wiederholung" label="Passwort wiederholen">
            <input id="wiederholung" type="password" className="field" autoComplete="new-password" value={wiederholung} onChange={(e) => setWiederholung(e.target.value)} />
          </Feld>
          <button type="submit" className="btn w-full" disabled={sendet}>
            {sendet ? 'Wird gespeichert …' : 'Passwort speichern'}
          </button>
        </form>
      </AuthRahmen>
    )
  }

  // ── Abgemeldet: Link anfordern ──────────────────────────────────────
  return (
    <AuthRahmen
      eyebrow="Für Betriebe"
      titel="Passwort vergessen?"
      text="Gib die E-Mail-Adresse eures Kontos ein. Wir schicken einen Link, über den du ein neues Passwort festlegst."
      fuss={<Link href="/betriebe/anmelden" className="underline underline-offset-4 hover:text-ink">Zurück zur Anmeldung</Link>}
    >
      <form onSubmit={anfordern} className="flex flex-col gap-5" noValidate>
        {linkFehler && !fehler && <Meldung art="fehler">{linkFehler}</Meldung>}
        {fehler && <Meldung art="fehler">{fehler}</Meldung>}
        <Feld id="email" label="E-Mail-Adresse">
          <input id="email" type="email" className="field" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Feld>
        <button type="submit" className="btn w-full" disabled={sendet}>
          {sendet ? 'Wird gesendet …' : 'Link schicken'}
        </button>
      </form>
    </AuthRahmen>
  )
}
