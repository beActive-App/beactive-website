'use client'

// Rahmen aller Seiten für angemeldete Betriebe: prüft, ob jemand angemeldet
// ist und ob das Konto ein Unternehmenskonto ist, zeigt den Kopf mit den
// Reitern und darunter den Inhalt der Seite.
//
// Diese Prüfung macht die Seite nur bequem (niemand sieht ein leeres
// Formular). Der eigentliche Schutz sitzt in der Datenbank: Ohne gültige
// Anmeldung gibt sie nichts heraus und nimmt nichts an.

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { usePortal } from './PortalProvider'
import { Laedt, Meldung, cx } from './Bausteine'
import KontoWechsler from './KontoWechsler'
import styles from './Portal.module.css'
import { profilIstFertig, profilIstLeer, type Profil } from '@/lib/portal/typen'

// `auch`: Unterseiten, bei denen derselbe Reiter markiert bleibt.
const reiter: Array<{ href: string; label: string; auch?: string[] }> = [
  { href: '/betriebe', label: 'Übersicht' },
  { href: '/betriebe/termin', label: 'Neuer Termin' },
  { href: '/betriebe/nachrichten', label: 'Nachrichten' },
  { href: '/betriebe/profil', label: 'Profil', auch: ['/betriebe/automatik'] },
  { href: '/betriebe/konto', label: 'Konto' },
]

function Hinweisseite({ titel, children }: { titel: string; children: React.ReactNode }) {
  return (
    <section className="py-16 md:py-24">
      <div className="wrap max-w-[620px]">
        <h1 className="text-[32px] md:text-[40px]">{titel}</h1>
        <div className="mt-6 flex flex-col gap-4 text-[16px] leading-relaxed text-ink-soft">{children}</div>
      </div>
    </section>
  )
}

export default function PortalSeite({
  children,
  /** Die Profil-Seite selbst darf man auch mit unfertigem Profil sehen. */
  ohneFertigesProfil = false,
}: {
  children: (profil: Profil | null) => React.ReactNode
  ohneFertigesProfil?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { konfiguriert, zustand, session, profil, profilLaedt, profilFehler, ladeProfil, abmelden, meldetAb, ungelesen, kontoHinweis } =
    usePortal()

  const privat = profil !== null && !profilIstLeer(profil) && profil.account_type !== 'business'
  const gesperrt = profil !== null && (profil.is_disabled || profil.banned_at !== null)
  const geloescht = profil !== null && profil.deleted_at !== null
  const unfertig = !profilLaedt && !profilFehler && (profil === null || !profilIstFertig(profil))
  const zumProfil = zustand === 'angemeldet' && unfertig && !privat && !gesperrt && !geloescht && !ohneFertigesProfil

  useEffect(() => {
    if (zustand === 'abgemeldet' && konfiguriert) router.replace('/betriebe/anmelden')
  }, [zustand, konfiguriert, router])

  // Neu registriert: erst das Profil ausfüllen, dann geht der Rest.
  useEffect(() => {
    if (zumProfil) router.replace('/betriebe/profil')
  }, [zumProfil, router])

  if (!konfiguriert) {
    return (
      <Hinweisseite titel="Gerade nicht erreichbar">
        <p className="m-0">
          Der Unternehmensbereich ist im Moment nicht erreichbar. Bitte versuch es später noch einmal oder schreib uns
          an <a className="text-accent underline underline-offset-4" href="mailto:partner@beactiveapp.de">partner@beactiveapp.de</a>.
        </p>
      </Hinweisseite>
    )
  }
  if (zustand !== 'angemeldet' || profilLaedt || zumProfil) return <Laedt />

  if (profilFehler) {
    return (
      <Hinweisseite titel="Das hat nicht geklappt">
        <Meldung art="fehler">
          {profilFehler} <button type="button" onClick={() => void ladeProfil()}>Noch einmal versuchen</button>
        </Meldung>
      </Hinweisseite>
    )
  }

  const abmeldeKnopf = (
    <button type="button" className="btn-ghost self-start" onClick={() => void abmelden()} disabled={meldetAb}>
      {meldetAb ? 'Wird abgemeldet …' : 'Abmelden'}
    </button>
  )

  if (gesperrt) {
    return (
      <Hinweisseite titel="Dieses Konto ist gesperrt">
        <p className="m-0">
          Wenn du glaubst, dass das ein Versehen ist, schreib uns an{' '}
          <a className="text-accent underline underline-offset-4" href="mailto:support@beactiveapp.de">support@beactiveapp.de</a>.
        </p>
        {abmeldeKnopf}
      </Hinweisseite>
    )
  }
  if (geloescht) {
    return (
      <Hinweisseite titel="Dieses Konto wurde gelöscht">
        <p className="m-0">
          Das Konto zu {session?.user.email} wurde in der App gelöscht. Wiederherstellen lässt es sich, indem du dich
          in der App wieder anmeldest – oder schreib uns an{' '}
          <a className="text-accent underline underline-offset-4" href="mailto:support@beactiveapp.de">support@beactiveapp.de</a>.
        </p>
        {abmeldeKnopf}
      </Hinweisseite>
    )
  }
  if (privat) {
    return (
      <Hinweisseite titel="Das ist ein privates Konto">
        <p className="m-0">
          Du bist mit <strong className="text-ink">{session?.user.email}</strong> angemeldet – einem privaten
          BeActive-Konto. Der Bereich hier ist für Betriebe; privat nutzt du BeActive in der App.
        </p>
        <p className="m-0">
          Für euren Betrieb braucht ihr ein eigenes Konto mit einer anderen E-Mail-Adresse.
        </p>
        <div className="flex flex-wrap gap-3">
          {abmeldeKnopf}
          <Link href="/partner" className="btn-ghost">Infos für Betriebe</Link>
        </div>
      </Hinweisseite>
    )
  }

  const name = profil && !profilIstLeer(profil) ? profil.full_name : 'Willkommen'

  return (
    <>
      <section className={styles.kopf}>
        <div className="wrap">
          <div className={styles.kopfZeile}>
            <div>
              <span className="eyebrow">Unternehmensbereich</span>
              <h1>
                {name}{' '}
                {profil?.is_verified && <span className={styles.siegel}>✓ Verifiziert</span>}
              </h1>
            </div>
            <KontoWechsler />
          </div>
          <nav className={styles.reiter} aria-label="Unternehmensbereich">
            {reiter.map((r) => {
              const aktiv = pathname === r.href || (r.auch?.includes(pathname) ?? false)
              const zahl = r.href === '/betriebe/nachrichten' ? ungelesen : 0
              return (
                <Link key={r.href} href={r.href} className={cx(aktiv && styles.aktiv)} aria-current={pathname === r.href ? 'page' : undefined}>
                  {r.label}
                  {zahl > 0 && (
                    <span className={styles.zaehler} aria-label={`${zahl} ungelesen`}>{zahl > 99 ? '99+' : zahl}</span>
                  )}
                </Link>
              )
            })}
          </nav>
        </div>
      </section>
      <section className="py-10 md:py-14">
        {/* key: Nach einem Konto-Wechsel fängt jede Seite frisch an – nichts
            vom vorherigen Konto bleibt in einem Formular stehen. */}
        <div className="wrap max-w-[860px]" key={session?.user.id}>
          {kontoHinweis && (
            <div className="mb-6">
              <Meldung art="ok">{kontoHinweis}</Meldung>
            </div>
          )}
          {children(profil)}
        </div>
      </section>
    </>
  )
}
