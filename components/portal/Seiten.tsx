'use client'

// Die Seiten für angemeldete Betriebe: jeweils der gemeinsame Rahmen
// (PortalSeite prüft die Anmeldung und zeigt die Reiter) plus der Inhalt.
// Die Dateien unter app/betriebe/ binden nur noch diese Bausteine ein.

import { Suspense } from 'react'
import PortalSeite from './PortalSeite'
import Uebersicht from './Uebersicht'
import ProfilFormular from './ProfilFormular'
import TerminSeite from './TerminSeite'
import Konto from './Konto'
import Automatik from './Automatik'
import Nachrichten from './Nachrichten'
import { Laedt } from './Bausteine'
import AdminStart from './admin/AdminStart'
import AdminNutzer from './admin/AdminNutzer'
import AdminTermine from './admin/AdminTermine'
import AdminMeldungen from './admin/AdminMeldungen'

export function UebersichtSeite() {
  return <PortalSeite>{(profil) => (profil ? <Uebersicht profil={profil} /> : null)}</PortalSeite>
}

export function ProfilSeite() {
  return (
    <PortalSeite ohneFertigesProfil>
      {/* key: Nach dem ersten Laden des Profils startet das Formular frisch. */}
      {(profil) => <ProfilFormular key={profil?.id ?? 'neu'} profil={profil} />}
    </PortalSeite>
  )
}

export function TerminSeiteRahmen() {
  return (
    <PortalSeite>
      {(profil) =>
        profil ? (
          // useSearchParams (in TerminSeite) braucht beim Vorab-Rendern
          // eine Suspense-Grenze.
          <Suspense fallback={<Laedt />}>
            <TerminSeite profil={profil} />
          </Suspense>
        ) : null
      }
    </PortalSeite>
  )
}

export function KontoSeite() {
  return <PortalSeite ohneFertigesProfil>{() => <Konto />}</PortalSeite>
}

export function AutomatikSeite() {
  return <PortalSeite>{(profil) => (profil ? <Automatik profil={profil} /> : null)}</PortalSeite>
}

export function NachrichtenSeite() {
  return (
    <PortalSeite>
      {(profil) =>
        profil ? (
          // Welche Unterhaltung offen ist, steht in der Adresse (?c=…) –
          // useSearchParams braucht dafür eine Suspense-Grenze.
          <Suspense fallback={<Laedt />}>
            <Nachrichten profil={profil} />
          </Suspense>
        ) : null
      }
    </PortalSeite>
  )
}

// ── Admin-Bereich (nur für Konten mit is_admin) ──────────────────────
// `nurAdmin` blendet die Seiten für alle anderen aus. Das ist nur
// Bequemlichkeit: Die Datenbank gäbe einem Nicht-Admin ohnehin nichts heraus.

export function AdminStartSeite() {
  return <PortalSeite nurAdmin>{() => <AdminStart />}</PortalSeite>
}

export function AdminNutzerSeite() {
  return (
    <PortalSeite nurAdmin>
      {() => (
        // Welches Konto offen ist, steht in der Adresse (?id=…).
        <Suspense fallback={<Laedt />}>
          <AdminNutzer />
        </Suspense>
      )}
    </PortalSeite>
  )
}

export function AdminTermineSeite() {
  return (
    <PortalSeite nurAdmin>
      {() => (
        <Suspense fallback={<Laedt />}>
          <AdminTermine />
        </Suspense>
      )}
    </PortalSeite>
  )
}

export function AdminMeldungenSeite() {
  return <PortalSeite nurAdmin>{() => <AdminMeldungen />}</PortalSeite>
}
