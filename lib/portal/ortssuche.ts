// Adress-Suche für Profil und Termine. Derselbe Dienst wie in der App:
// Photon von komoot (Daten aus OpenStreetMap). Der Browser fragt dort
// direkt an; gespeichert wird nur die Adresse, die jemand auswählt.

export type Ort = {
  id: string
  /** Erste Zeile im Vorschlag: Name des Ortes oder Straße mit Hausnummer */
  titel: string
  /** Zweite Zeile: Stadtteil, PLZ, Stadt … */
  zusatz: string
  /** Ganze Zeile, so wird sie als Ort eines Termins gespeichert */
  anzeige: string
  /** „Straße Hausnummer“ */
  strasse: string
  stadt: string
  plz: string
  lat: number
  lng: number
}

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] }
  properties?: {
    osm_id?: number
    osm_type?: string
    /** Art des Treffers: house, street, locality, city, county … */
    type?: string
    osm_key?: string
    name?: string
    street?: string
    housenumber?: string
    postcode?: string
    city?: string
    town?: string
    village?: string
    district?: string
    locality?: string
    county?: string
    state?: string
    country?: string
  }
}

const sauber = (s: string | undefined) => (s ?? '').trim()

function ohneDoppelte(teile: string[]): string[] {
  const gesehen = new Set<string>()
  return teile.filter((t) => t && !gesehen.has(t.toLowerCase()) && Boolean(gesehen.add(t.toLowerCase())))
}

/** Ganze Gebiete (Stadt, Landkreis, Bundesland) sind kein Ort für einen Termin. */
const GEBIETE = new Set(['city', 'district', 'county', 'state', 'country'])

/**
 * Ein benannter Ort ohne Hausnummer – ein Platz, ein Park, ein Festplatz.
 * Er muss einen Namen haben und in einer Stadt liegen, damit der Termin
 * einer Stadt zugeordnet werden kann.
 */
function istBenannterOrt(p: NonNullable<PhotonFeature['properties']>): boolean {
  if (!sauber(p.name)) return false
  if (GEBIETE.has(p.type ?? '') || p.osm_key === 'boundary') return false
  return Boolean(sauber(p.city) || sauber(p.town) || sauber(p.village))
}

function ausFeature(f: PhotonFeature, auchOhneHausnummer: boolean): Ort | null {
  const p = f.properties ?? {}
  const koordinaten = f.geometry?.coordinates
  if (!koordinaten) return null
  const strasse = sauber(p.street)
  const hausnummer = sauber(p.housenumber)
  const name = sauber(p.name)
  const vollstaendig = Boolean(strasse && hausnummer)
  // Für das Profil nur vollständige Adressen: Ohne Hausnummer landet der
  // Punkt auf der Karte irgendwo in der Straße. Für Termine gehen zusätzlich
  // benannte Orte wie „Marktplatz“ oder ein Park.
  if (!vollstaendig && !(auchOhneHausnummer && istBenannterOrt(p))) return null

  const adresse = vollstaendig ? `${strasse} ${hausnummer}` : strasse
  const titel = !adresse
    ? name
    : name && name.toLowerCase() !== adresse.toLowerCase()
      ? `${name}, ${adresse}`
      : adresse
  const stadt = sauber(p.city) || sauber(p.town) || sauber(p.village) || sauber(p.county) || name
  const zusatz = ohneDoppelte([
    sauber(p.district) || sauber(p.locality),
    sauber(p.postcode),
    stadt,
    sauber(p.state),
    sauber(p.country),
  ]).join(', ')

  return {
    id: `${p.osm_type ?? ''}${p.osm_id ?? `${koordinaten[0]},${koordinaten[1]}`}`,
    titel,
    zusatz,
    anzeige: [titel, zusatz].filter(Boolean).join(', '),
    strasse: adresse,
    stadt,
    plz: sauber(p.postcode),
    lng: koordinaten[0],
    lat: koordinaten[1],
  }
}

/**
 * Sucht Adressen zum Suchtext. Wirft nicht – bei Fehlern kommt eine leere
 * Liste. `auchOhneHausnummer`: zusätzlich benannte Orte ohne Hausnummer.
 */
export async function sucheOrte(text: string, signal?: AbortSignal, auchOhneHausnummer = false): Promise<Ort[]> {
  const q = text.trim()
  if (q.length < 3) return []
  const url = new URL('https://photon.komoot.io/api')
  url.searchParams.set('q', q)
  url.searchParams.set('limit', '20')
  url.searchParams.set('lang', 'de')
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } })
    if (!res.ok) return []
    const daten = (await res.json()) as { features?: PhotonFeature[] }
    const gesehen = new Set<string>()
    return (daten.features ?? [])
      .map((f) => ausFeature(f, auchOhneHausnummer))
      .filter((o): o is Ort => o !== null)
      // Derselbe Platz steht oft mehrfach in den Kartendaten (als Fläche und
      // als Weg). In der Liste sähen die Treffer gleich aus – einer reicht.
      .filter((o) => !gesehen.has(o.id) && !gesehen.has(o.anzeige) && Boolean(gesehen.add(o.id).add(o.anzeige)))
      .slice(0, 8)
  } catch {
    return []
  }
}
