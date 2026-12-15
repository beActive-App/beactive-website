'use client'

// Kleine Bausteine, die mehrere Seiten des Unternehmensbereichs teilen.

import { useEffect, useState } from 'react'
import { signierteAdresse } from '@/lib/portal/bilder'
import { usePortal } from './PortalProvider'
import styles from './Portal.module.css'

export function cx(...klassen: Array<string | false | undefined | null>) {
  return klassen.filter(Boolean).join(' ')
}

/** Rahmen der Seiten ohne Anmeldung: eine schmale Karte in der Mitte. */
export function AuthRahmen({
  eyebrow,
  titel,
  text,
  children,
  fuss,
}: {
  eyebrow: string
  titel: string
  text?: React.ReactNode
  children: React.ReactNode
  fuss?: React.ReactNode
}) {
  return (
    <section className="py-14 md:py-20">
      <div className="wrap max-w-[520px]">
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="mt-4 text-[34px] md:text-[44px]">{titel}</h1>
        {text && <p className="mt-4 text-[16px] leading-relaxed text-ink-soft">{text}</p>}
        <div className="card mt-8 p-6 sm:p-8">{children}</div>
        {fuss && <div className="mt-6 text-[15px] text-ink-soft">{fuss}</div>}
      </div>
    </section>
  )
}

/** Meldung über einem Formular. `role` sorgt dafür, dass Screenreader sie vorlesen. */
export function Meldung({ art = 'hinweis', children }: { art?: 'fehler' | 'ok' | 'hinweis'; children: React.ReactNode }) {
  return (
    <div
      role={art === 'fehler' ? 'alert' : 'status'}
      className={cx(styles.meldung, art === 'fehler' && styles.fehler, art === 'ok' && styles.ok)}
    >
      {children}
    </div>
  )
}

/** Beschriftung, Eingabe, darunter Fehler oder Hinweis. */
export function Feld({
  id,
  label,
  fehler,
  hinweis,
  children,
}: {
  id: string
  label: string
  fehler?: string
  hinweis?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children}
      {fehler ? (
        <p id={`${id}-fehler`} className={styles.feldFehler}>{fehler}</p>
      ) : hinweis ? (
        <p className={styles.feldHinweis}>{hinweis}</p>
      ) : null}
    </div>
  )
}

/** Platzhalter, solange Sitzung oder Daten geladen werden. */
export function Laedt({ text = 'Lädt …' }: { text?: string }) {
  return <p className={styles.laedt} role="status">{text}</p>
}

/**
 * Zeigt ein gespeichertes Bild. Die Speicher-Ordner sind privat, deshalb
 * holt der Baustein erst eine signierte Adresse (siehe lib/portal/bilder.ts).
 */
export function Bild({ adresse, alt }: { adresse: string; alt: string }) {
  const { supabase } = usePortal()
  const [geladen, setGeladen] = useState<{ fuer: string; src: string } | null>(null)

  useEffect(() => {
    if (!supabase || !adresse) return
    let aktuell = true
    void signierteAdresse(supabase, adresse).then((src) => {
      if (aktuell && src) setGeladen({ fuer: adresse, src })
    })
    return () => {
      aktuell = false
    }
  }, [supabase, adresse])

  if (!geladen || geladen.fuer !== adresse) return null
  // Signierte Adressen wechseln stündlich – next/image würde sie jedes Mal
  // neu verarbeiten, deshalb ein einfaches <img>.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={geladen.src} alt={alt} />
}

/** Übersetzt Fehler der Anmeldung in einen Satz, mit dem man etwas anfangen kann. */
export function anmeldeFehler(fehler: { code?: string; message?: string; status?: number } | null): string {
  const code = fehler?.code ?? ''
  if (code === 'invalid_credentials') return 'E-Mail-Adresse oder Passwort stimmen nicht.'
  if (code === 'email_not_confirmed') return 'Deine E-Mail-Adresse ist noch nicht bestätigt.'
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || fehler?.status === 429) {
    return 'Das waren zu viele Versuche. Bitte warte ein paar Minuten und probier es dann noch einmal.'
  }
  if (code === 'weak_password') return 'Das Passwort ist zu schwach. Nimm mindestens 8 Zeichen.'
  if (code === 'same_password') return 'Das neue Passwort muss sich vom alten unterscheiden.'
  if (code === 'user_banned') return 'Dieses Konto ist gesperrt. Schreib uns an support@beactiveapp.de.'
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'Bitte prüfe die E-Mail-Adresse.'
  return 'Das hat gerade nicht geklappt. Bitte prüfe deine Internetverbindung und probier es noch einmal.'
}

export const EMAIL_MUSTER = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const MIN_PASSWORT = 8
