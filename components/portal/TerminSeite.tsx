'use client'

// Lädt – falls in der Adresse eine ?id= steht – den Termin, der bearbeitet
// werden soll, und zeigt dann das Formular. Ohne id ist es ein neuer Termin;
// ?art=angebot schaltet gleich auf „Angebot mit Rabatt“.

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { usePortal } from './PortalProvider'
import { Laedt, Meldung } from './Bausteine'
import TerminFormular from './TerminFormular'
import { TERMIN_SPALTEN, type Profil, type Termin } from '@/lib/portal/typen'

type Geladen = { fuer: string; termin: Termin | null; fehler: boolean }

export default function TerminSeite({ profil }: { profil: Profil }) {
  const params = useSearchParams()
  const id = params.get('id') ?? ''
  const alsAngebot = params.get('art') === 'angebot'
  const { supabase } = usePortal()
  const [geladen, setGeladen] = useState<Geladen | null>(null)

  useEffect(() => {
    if (!supabase || !id) return
    let aktuell = true
    void supabase
      .from('events')
      .select(TERMIN_SPALTEN)
      .eq('id', id)
      // Nur eigene, nicht gelöschte Termine – fremde gibt die Datenbank
      // zum Bearbeiten ohnehin nicht her.
      .eq('creator_id', profil.id)
      .is('deleted_at', null)
      .maybeSingle()
      .then(({ data, error }) => {
        if (aktuell) setGeladen({ fuer: id, termin: (data as unknown as Termin | null) ?? null, fehler: Boolean(error) })
      })
    return () => {
      aktuell = false
    }
  }, [supabase, id, profil.id])

  if (!id) return <TerminFormular key={alsAngebot ? 'neu-angebot' : 'neu'} profil={profil} termin={null} alsAngebot={alsAngebot} />
  if (!geladen || geladen.fuer !== id) return <Laedt />

  if (geladen.fehler) {
    return (
      <Meldung art="fehler">
        Der Termin ließ sich gerade nicht laden. Bitte lad die Seite neu. <Link href="/betriebe">Zur Übersicht</Link>
      </Meldung>
    )
  }
  if (!geladen.termin) {
    return (
      <Meldung art="fehler">
        Diesen Termin gibt es nicht mehr. <Link href="/betriebe">Zur Übersicht</Link>
      </Meldung>
    )
  }
  if (geladen.termin.is_auto_posted) {
    return (
      <Meldung>
        Das ist ein automatischer Eintrag aus euren Öffnungszeiten. Titel, Ort und Tage ändert ihr unter{' '}
        <Link href="/betriebe/automatik">Automatische Einträge</Link>, die Uhrzeiten über die Öffnungszeiten im{' '}
        <Link href="/betriebe/profil">Profil</Link>.
      </Meldung>
    )
  }
  return <TerminFormular key={geladen.termin.id} profil={profil} termin={geladen.termin} alsAngebot={false} />
}
