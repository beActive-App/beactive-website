// Datentypen und feste Listen für den Unternehmensbereich (/betriebe).
// Die Namen der Felder sind die Spaltennamen der Datenbank (Tabellen
// `profiles` und `events`) – dieselben, mit denen die App arbeitet.

// ── Wochentage und Öffnungszeiten ─────────────────────────────────────

export const WOCHENTAGE = [
  { key: 'monday', kurz: 'Mo', lang: 'Montag' },
  { key: 'tuesday', kurz: 'Di', lang: 'Dienstag' },
  { key: 'wednesday', kurz: 'Mi', lang: 'Mittwoch' },
  { key: 'thursday', kurz: 'Do', lang: 'Donnerstag' },
  { key: 'friday', kurz: 'Fr', lang: 'Freitag' },
  { key: 'saturday', kurz: 'Sa', lang: 'Samstag' },
  { key: 'sunday', kurz: 'So', lang: 'Sonntag' },
] as const

export type Wochentag = (typeof WOCHENTAGE)[number]['key']

/** Ein Tag in `opening_hours_json`. Zeiten als „HH:mm“. */
export type OeffnungsTag = { closed: boolean; open: string; close: string }
export type OeffnungsWoche = Partial<Record<Wochentag, OeffnungsTag>>

/** Ein Tag ohne Eintrag gilt als geschlossen – wie in der App. */
export const TAG_GESCHLOSSEN: OeffnungsTag = { closed: true, open: '09:00', close: '18:00' }

export function tagVon(woche: OeffnungsWoche, tag: Wochentag): OeffnungsTag {
  const t = woche[tag]
  if (!t) return TAG_GESCHLOSSEN
  return { closed: Boolean(t.closed), open: t.open || '09:00', close: t.close || '18:00' }
}

/**
 * Die Kurzfassung für die Spalte `opening_hours`, z. B.
 * „Mo–Fr 09:00–18:00, Sa–So geschlossen“. Aufeinanderfolgende Tage mit
 * denselben Zeiten werden zusammengefasst (gleiche Regel wie in der App).
 */
export function oeffnungszeitenText(woche: OeffnungsWoche): string {
  const gruppen: Array<{ von: string; bis: string; tag: OeffnungsTag }> = []
  for (const w of WOCHENTAGE) {
    const tag = tagVon(woche, w.key)
    const letzte = gruppen[gruppen.length - 1]
    const gleich =
      letzte &&
      letzte.tag.closed === tag.closed &&
      (tag.closed || (letzte.tag.open === tag.open && letzte.tag.close === tag.close))
    if (gleich) letzte.bis = w.kurz
    else gruppen.push({ von: w.kurz, bis: w.kurz, tag })
  }
  return gruppen
    .map((g) => {
      const tage = g.von === g.bis ? g.von : `${g.von}–${g.bis}`
      return g.tag.closed ? `${tage} geschlossen` : `${tage} ${g.tag.open}–${g.tag.close}`
    })
    .join(', ')
}

export function alleGeschlossen(woche: OeffnungsWoche): boolean {
  return WOCHENTAGE.every((w) => tagVon(woche, w.key).closed)
}

// ── Profil ────────────────────────────────────────────────────────────

export type Profil = {
  id: string
  email: string
  full_name: string
  description: string
  avatar_url: string
  city: string
  account_type: 'personal' | 'business'
  website: string
  instagram_handle: string
  opening_hours: string
  opening_hours_json: OeffnungsWoche
  auto_post_during_hours: boolean
  /** Fotos vom Betrieb, die im Profil in der App als Galerie erscheinen */
  business_images: string[]
  reservation_url: string | null
  address: string
  postal_code: string
  latitude: number | null
  longitude: number | null
  is_verified: boolean
  is_disabled: boolean
  /** Admin-Konto: sieht zusätzlich den Admin-Bereich. Setzen kann das nur die Datenbank selbst. */
  is_admin: boolean
  banned_at: string | null
  deleted_at: string | null
}

export const PROFIL_SPALTEN =
  'id, email, full_name, description, avatar_url, city, account_type, website, instagram_handle, opening_hours, opening_hours_json, auto_post_during_hours, business_images, reservation_url, address, postal_code, latitude, longitude, is_verified, is_disabled, is_admin, banned_at, deleted_at'

/** So viele Fotos lässt die Datenbank im Profil zu. */
export const MAX_BETRIEBSFOTOS = 10

/** Neu registriert: Das Profil ist noch leer, die Kontoart noch offen. */
export function profilIstLeer(p: Profil): boolean {
  return p.full_name.trim() === ''
}

/** Das braucht die Datenbank mindestens, bevor ein Termin angelegt werden darf. */
export function profilIstFertig(p: Profil): boolean {
  return p.account_type === 'business' && p.full_name.trim().length >= 2 && p.city.trim().length >= 2
}

/** Adresse in einer Zeile, wie sie als Ort eines Termins vorbelegt wird. */
export function adresszeile(p: Pick<Profil, 'address' | 'postal_code' | 'city'>): string {
  const ort = [p.postal_code.trim(), p.city.trim()].filter(Boolean).join(' ')
  return [p.address.trim(), ort].filter(Boolean).join(', ')
}

// ── Termine und Angebote ──────────────────────────────────────────────

/** Die drei Arten, einen Rabatt anzugeben (`discount_kind`). */
export type RabattArt = 'price' | 'percent' | 'deal'

export type Wiederholung = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'custom'

export const WIEDERHOLUNGEN: Array<{ key: Wiederholung; label: string }> = [
  { key: 'none', label: 'Einmalig' },
  { key: 'daily', label: 'Täglich' },
  { key: 'weekly', label: 'Jede Woche' },
  { key: 'biweekly', label: 'Alle zwei Wochen' },
  { key: 'monthly', label: 'Jeden Monat' },
  { key: 'yearly', label: 'Jedes Jahr' },
  { key: 'custom', label: 'An bestimmten Wochentagen' },
]

/**
 * Wer einen Termin sehen darf (`events.audience`): alle, nur Follower des
 * Betriebs oder nur ausgewählte Personen (Tabelle `event_audience_users`).
 */
export type Zielgruppe = 'everyone' | 'followers' | 'selected'

export const ZIELGRUPPEN: Array<{ key: Zielgruppe; label: string; text: string }> = [
  { key: 'everyone', label: 'Alle', text: 'Steht für alle in der App und auf der Website.' },
  { key: 'followers', label: 'Nur Follower', text: 'Nur wer euch in der App folgt, sieht den Eintrag.' },
  { key: 'selected', label: 'Bestimmte Personen', text: 'Nur die Leute, die ihr hier auswählt, sehen den Eintrag.' },
]

/** Eine Person aus der Suche (Datenbank-Funktion `search_profiles`). */
export type Person = { id: string; name: string; stadt: string; avatar: string }

export type Termin = {
  id: string
  creator_id: string
  title: string
  description: string
  city: string
  postal_code: string
  location_title: string
  latitude: number | null
  longitude: number | null
  category: string
  topic: string | null
  starts_at: string
  ends_at: string
  /** 0 = unbegrenzt */
  max_participants: number
  event_images: string[]
  recurrence_type: Wiederholung
  recurrence_days: Wochentag[]
  is_discounted: boolean
  original_price: number | null
  discounted_price: number | null
  discount_kind: RabattArt | null
  discount_percent: number | null
  discount_label: string | null
  ticket_url: string | null
  themes: string[]
  themes_manual: boolean
  audience: Zielgruppe
  /** Automatischer Öffnungszeiten-Eintrag („… ist geöffnet“) */
  is_auto_posted: boolean
}

export const TERMIN_SPALTEN =
  'id, creator_id, title, description, city, postal_code, location_title, latitude, longitude, category, topic, starts_at, ends_at, max_participants, event_images, recurrence_type, recurrence_days, is_discounted, original_price, discounted_price, discount_kind, discount_percent, discount_label, ticket_url, themes, themes_manual, audience, is_auto_posted'

/**
 * Themen, unter denen ein Termin in der App gefunden wird (höchstens drei).
 * `kategorie` ist die ältere Grobeinteilung; das erste gewählte Thema
 * bestimmt sie (Spalte `topic`).
 */
export const THEMEN = [
  { slug: 'kino', label: 'Kino', kategorie: 'culture' },
  { slug: 'buehne', label: 'Bühne & Comedy', kategorie: 'culture' },
  { slug: 'musik', label: 'Musik', kategorie: 'culture' },
  { slug: 'party', label: 'Party', kategorie: 'culture' },
  { slug: 'sport', label: 'Sport', kategorie: 'sport' },
  { slug: 'spiele', label: 'Spiele & Freizeit', kategorie: 'other' },
  { slug: 'essen', label: 'Essen & Trinken', kategorie: 'other' },
  { slug: 'kunst', label: 'Kunst', kategorie: 'culture' },
  { slug: 'lesung', label: 'Lesung & Vortrag', kategorie: 'culture' },
  { slug: 'lernen', label: 'Lernen & Workshop', kategorie: 'productivity' },
  { slug: 'treffen', label: 'Leute treffen', kategorie: 'other' },
  { slug: 'draussen', label: 'Draußen', kategorie: 'nature' },
  { slug: 'markt', label: 'Markt', kategorie: 'other' },
  { slug: 'sonstiges', label: 'Sonstiges', kategorie: 'other' },
] as const

export const MAX_THEMEN = 3
export const MAX_BILDER = 5

export function themaKategorie(slug: string | undefined): string | null {
  return THEMEN.find((t) => t.slug === slug)?.kategorie ?? null
}

/** „−20 %“, „8 € statt 12 €“, „2 für 1“ – kurze Angabe für Listen. */
export function rabattText(t: Pick<Termin, 'is_discounted' | 'discount_kind' | 'discount_percent' | 'discount_label' | 'original_price' | 'discounted_price'>): string {
  if (!t.is_discounted) return ''
  if (t.discount_kind === 'percent' && t.discount_percent) return `−${t.discount_percent} %`
  if (t.discount_kind === 'deal' && t.discount_label) return t.discount_label
  if (t.original_price != null && t.discounted_price != null) {
    return `${euro(t.discounted_price)} statt ${euro(t.original_price)}`
  }
  return 'Angebot'
}

export function euro(betrag: number): string {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: Number.isInteger(betrag) ? 0 : 2,
  }).format(betrag)
}

/** „12,50“ oder „12.5“ → 12.5; leer oder Unsinn → null. */
export function lesePreis(text: string): number | null {
  const t = text.trim().replace(/\s|€/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Number(t)
}

// ── Automatische Einträge aus den Öffnungszeiten ──────────────────────

/**
 * Vorlage für den automatischen Eintrag eines Wochentags (Tabelle
 * `business_event_templates`, eine Zeile je Betrieb und Wochentag). Ein
 * Dienst auf dem Server legt daraus alle paar Minuten die Einträge der
 * nächsten Tage an – immer für die Zeit, in der laut Profil geöffnet ist.
 */
export type Vorlage = {
  weekday: Wochentag
  is_enabled: boolean
  title: string
  description: string
  location_title: string
  city: string
  postal_code: string
  latitude: number | null
  longitude: number | null
  /** 0 = unbegrenzt */
  max_participants: number
  visibility: 'open' | 'request'
  chat_mode: 'full' | 'emote'
  event_images: string[]
  topic: string | null
  themes: string[]
}

export const VORLAGE_SPALTEN =
  'weekday, is_enabled, title, description, location_title, city, postal_code, latitude, longitude, max_participants, visibility, chat_mode, event_images, topic, themes'

/** Was an einer Vorlage der Inhalt ist – also alles außer Tag und Schalter. */
export type VorlagenInhalt = Omit<Vorlage, 'weekday' | 'is_enabled'>

export function leererInhalt(): VorlagenInhalt {
  return {
    title: '',
    description: '',
    location_title: '',
    city: '',
    postal_code: '',
    latitude: null,
    longitude: null,
    max_participants: 0,
    visibility: 'open',
    chat_mode: 'full',
    event_images: [],
    topic: null,
    themes: [],
  }
}

export function inhaltVon(v: Vorlage): VorlagenInhalt {
  return {
    title: v.title,
    description: v.description,
    location_title: v.location_title,
    city: v.city,
    postal_code: v.postal_code,
    latitude: v.latitude,
    longitude: v.longitude,
    max_participants: v.max_participants,
    visibility: v.visibility,
    chat_mode: v.chat_mode,
    event_images: v.event_images ?? [],
    topic: v.topic,
    themes: v.themes ?? [],
  }
}

// ── Nachrichten ───────────────────────────────────────────────────────

/** Eine Unterhaltung, wie `get_direct_conversations` sie liefert. */
export type Unterhaltung = {
  id: string
  counterpart_id: string
  counterpart_name: string
  counterpart_avatar_url: string
  last_message_at: string | null
  last_message_preview: string | null
  last_sender_id: string | null
  unread_count: number
}

/** Eine Zeile aus `direct_messages`. Entweder Text oder Bild, nie beides. */
export type Nachricht = {
  id: string
  conversation_id: string
  sender_id: string
  message_text: string
  image_url: string | null
  created_at: string
  read_at: string | null
}

export const NACHRICHT_SPALTEN = 'id, conversation_id, sender_id, message_text, image_url, created_at, read_at'
export const MAX_NACHRICHT = 1000

// ── Datum ─────────────────────────────────────────────────────────────

/** Date → Wert für <input type="datetime-local"> in Ortszeit des Browsers. */
export function fuerEingabe(d: Date): string {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`
}

const DATUM = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
const UHRZEIT = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })

/** „Di., 16. Dez., 19:00–22:00“ */
export function zeitraumText(startIso: string, endeIso: string): string {
  const start = new Date(startIso)
  const ende = new Date(endeIso)
  const gleicherTag = start.toDateString() === ende.toDateString()
  return gleicherTag
    ? `${DATUM.format(start)}, ${UHRZEIT.format(start)}–${UHRZEIT.format(ende)}`
    : `${DATUM.format(start)}, ${UHRZEIT.format(start)} – ${DATUM.format(ende)}, ${UHRZEIT.format(ende)}`
}

const TAG_LANG = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
const TAG_KURZ = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })

/** „14:05“ */
export function uhrzeit(iso: string): string {
  return UHRZEIT.format(new Date(iso))
}

/** „Heute“, „Gestern“ oder „Dienstag, 16. Dezember“ – als Trenner in einer Unterhaltung. */
export function tagText(iso: string, jetzt: number): string {
  const tag = new Date(iso)
  const heute = new Date(jetzt)
  const gestern = new Date(jetzt - 24 * 60 * 60 * 1000)
  if (tag.toDateString() === heute.toDateString()) return 'Heute'
  if (tag.toDateString() === gestern.toDateString()) return 'Gestern'
  return TAG_LANG.format(tag)
}

/** Kurze Zeitangabe für die Liste: heute die Uhrzeit, sonst das Datum. */
export function kurzZeit(iso: string, jetzt: number): string {
  const tag = new Date(iso)
  return tag.toDateString() === new Date(jetzt).toDateString() ? UHRZEIT.format(tag) : TAG_KURZ.format(tag)
}
