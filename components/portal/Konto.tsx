'use client'

import Link from 'next/link'
import { usePortal } from './PortalProvider'
import { useLaunch } from '@/components/site/LaunchContext'
import styles from './Portal.module.css'

export default function Konto() {
  const { session, abmelden } = usePortal()
  const { istGestartet, appStoreUrl } = useLaunch()

  return (
    <div>
      <div className={styles.abschnitt}>
        <h2>Anmeldung</h2>
        <p className={styles.text}>
          Angemeldet als <strong className="text-ink">{session?.user.email}</strong>. Dasselbe Konto gilt in der App.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/betriebe/passwort" className="btn-ghost">Passwort ändern</Link>
          <button type="button" className="btn-ghost" onClick={() => void abmelden()}>Abmelden</button>
        </div>
      </div>

      <div className={styles.abschnitt}>
        <h2>Web und App</h2>
        <p className={styles.text}>
          Alles, was ihr hier ändert, steht sofort in der App – und umgekehrt. Push-Nachrichten gibt es nur in der
          App: Wenn euch ein Gast schreibt, meldet sich das Handy; hier seht ihr neue Nachrichten, solange die Seite
          offen ist.
        </p>
        {istGestartet && (
          <div className="mt-5">
            <a href={appStoreUrl} className="btn-ghost" target="_blank" rel="noopener noreferrer">BeActive im App Store</a>
          </div>
        )}
      </div>

      <div className={styles.abschnitt}>
        <h2>Hilfe</h2>
        <p className={styles.text}>
          Fragen, etwas klappt nicht, oder ihr wollt den Haken „Verifiziert“? Schreibt an{' '}
          <a className="text-accent underline underline-offset-4" href="mailto:partner@beactiveapp.de">partner@beactiveapp.de</a>.
        </p>
      </div>

      <div className={styles.abschnitt}>
        <h2>Konto löschen</h2>
        <p className={styles.text}>
          Das Konto mit Profil, Terminen und Angeboten löscht ihr in der App oder per E-Mail.{' '}
          <Link href="/konto-loeschen" className="text-accent underline underline-offset-4">So geht es</Link>
        </p>
      </div>
    </div>
  )
}
