// Der Admin-Bereich: dieselben Abfragen und Befehle wie in der App
// (dort: Services/AdminService.swift).
//
// Ob jemand Admin ist, steht in `profiles.is_admin` und lässt sich nur in
// der Datenbank selbst setzen. Alles hier geht mit dem ganz normalen
// öffentlichen Schlüssel und der Anmeldung des Admins an die Datenbank – ob
// eine Abfrage etwas zurückgibt oder ein Befehl wirkt, entscheidet allein
// sie (Row Level Security und die Prüfung in den `admin_…`-Funktionen). Ein
// Nicht-Admin, der diese Seite aufruft, bekommt leere Listen und Fehler.

import type { SupabaseClient } from '@supabase/supabase-js'
import { loescheBild } from './bilder'

// ── Vollständig laden ─────────────────────────────────────────────────

/**
 * Lädt eine Liste ganz, Seite für Seite. Die Datenbank-Schnittstelle gibt
 * je Anfrage höchstens 1000 Zeilen heraus – ohne das hier fehlte ab der
 * 1001. Zeile still der Rest (und die Suche fände ihn nicht).
 *
 * `seite` stellt die Anfrage für die Zeilen `von` bis `bis`. Sie muss mit
 * `{ count: 'exact' }` fragen (daran ist zu sehen, wann alles da ist) und
 * eindeutig sortieren, damit zwischen zwei Seiten nichts verrutscht.
 * Rückgabe null: Eine der Anfragen ist gescheitert.
 */
export async function ladeAlle<T>(
  seite: (von: number, bis: number) => PromiseLike<{ data: unknown; error: unknown; count: number | null }>,
): Promise<T[] | null> {
  const alle: T[] = []
  // 50 Seiten sind 50 000 Zeilen – die Grenze verhindert nur eine Endlosschleife.
  for (let runde = 0; runde < 50; runde++) {
    const { data, error, count } = await seite(alle.length, alle.length + 999)
    if (error || !Array.isArray(data)) return null
    alle.push(...(data as T[]))
    if (data.length === 0 || count === null || alle.length >= count) break
  }
  return alle
}

// ── Nutzer ────────────────────────────────────────────────────────────

export type AdminNutzer = {
  id: string
  email: string | null
  full_name: string | null
  city: string | null
  account_type: string | null
  is_admin: boolean
  is_verified: boolean
  is_curated: boolean
  curated_for: string | null
  is_disabled: boolean
  banned_at: string | null
  deleted_at: string | null
  created_at: string
}

export const NUTZER_SPALTEN =
  'id, email, full_name, city, account_type, is_admin, is_verified, is_curated, curated_for, is_disabled, banned_at, deleted_at, created_at'

/** Das ganze Profil, wie die Detail-Ansicht es zeigt. */
export type AdminProfil = AdminNutzer & {
  description: string | null
  avatar_url: string | null
  address: string | null
  postal_code: string | null
  website: string | null
  instagram_handle: string | null
  opening_hours: string | null
}

export const PROFIL_ADMIN_SPALTEN = `${NUTZER_SPALTEN}, description, avatar_url, address, postal_code, website, instagram_handle, opening_hours`

export function nutzerName(n: Pick<AdminNutzer, 'full_name' | 'email'>): string {
  return n.full_name?.trim() || n.email || 'Ohne Namen'
}

/** Die kleinen Kennzeichen an einem Nutzer – in derselben Reihenfolge wie in der App. */
export function nutzerMarken(n: AdminNutzer): string[] {
  const marken: string[] = []
  if (n.is_admin) marken.push('Admin')
  if (n.banned_at) marken.push('Gesperrt')
  else if (n.deleted_at) marken.push('Gelöscht')
  if (n.is_curated) marken.push('Redaktion')
  if (n.is_disabled) marken.push('Deaktiviert')
  if (n.is_verified) marken.push('Verifiziert')
  return marken
}

/** Sperrt ein Konto: Profil und seine Termine verschwinden, das Gerät bekommt eine Mitteilung. */
export async function sperreNutzer(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { error } = await supabase.rpc('admin_ban_user', { p_user_id: userId })
  if (error) return false
  // Die Mitteilung ist Beiwerk: Scheitert sie, ist das Konto trotzdem gesperrt.
  void supabase.functions.invoke('send-admin-ban-notification', { body: { user_id: userId.toLowerCase() } }).catch(() => {})
  return true
}

export async function entsperreNutzer(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { error } = await supabase.rpc('admin_unban_user', { p_user_id: userId })
  return !error
}

export async function setzeVerifiziert(supabase: SupabaseClient, userId: string, verifiziert: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('admin_set_verified', { p_user_id: userId, p_verified: verifiziert })
  return !error
}

/** Blendet ein Redaktionskonto samt seiner Termine aus (oder wieder ein). */
export async function setzeDeaktiviert(supabase: SupabaseClient, userId: string, deaktiviert: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('admin_set_account_disabled', { p_user_id: userId, p_disabled: deaktiviert })
  return !error
}

// ── Meldungen ─────────────────────────────────────────────────────────

export type AdminMeldung = {
  id: string
  reporter_id: string | null
  target_type: 'message' | 'event' | 'user' | 'direct_message' | string
  target_id: string | null
  target_summary: string | null
  event_id: string | null
  event_title: string | null
  reason: string | null
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
  reporter_name: string | null
  reporter_account_type: string | null
  target_name: string | null
}

/** Eine Meldung gegen einen bestimmten Nutzer (kürzere Zeile aus `admin_list_reports_for_user`). */
export type NutzerMeldung = {
  id: string
  target_type: string
  target_id: string | null
  target_summary: string | null
  reason: string | null
  created_at: string
  resolved_at: string | null
  reporter_id: string | null
  reporter_name: string | null
}

export function meldungsArt(art: string): string {
  if (art === 'event') return 'Termin'
  if (art === 'user') return 'Profil'
  if (art === 'message') return 'Chat-Nachricht'
  if (art === 'direct_message') return 'Direktnachricht'
  return art
}

/**
 * Hat ein Befehl wirklich eine Zeile getroffen? Lässt die Datenbank ihn
 * nicht zu (etwa weil das Konto kein Admin mehr ist), meldet sie keinen
 * Fehler – sie ändert nur nichts. Deshalb lassen sich alle Befehle hier die
 * betroffenen Zeilen zurückgeben und zählen nach.
 */
export function hatGewirkt(antwort: { data: unknown; error: unknown }): boolean {
  return !antwort.error && Array.isArray(antwort.data) && antwort.data.length > 0
}

export async function erledigeMeldung(supabase: SupabaseClient, meldungId: string, adminId: string): Promise<boolean> {
  return hatGewirkt(
    await supabase
      .from('reports')
      .update({ resolved_at: new Date().toISOString(), resolved_by: adminId })
      .eq('id', meldungId)
      .select('id'),
  )
}

// ── Termine ───────────────────────────────────────────────────────────

export type AdminTermin = {
  id: string
  creator_id: string
  title: string
  description: string | null
  city: string | null
  location_title: string | null
  category: string | null
  starts_at: string
  ends_at: string
  audience: 'everyone' | 'followers' | 'selected' | string
  max_participants: number
  is_discounted: boolean
  is_auto_posted: boolean
  event_images: string[] | null
  organizer_name: string | null
  source_url: string | null
  deleted_at: string | null
}

export const ADMIN_TERMIN_SPALTEN =
  'id, creator_id, title, description, city, location_title, category, starts_at, ends_at, audience, max_participants, is_discounted, is_auto_posted, event_images, organizer_name, source_url, deleted_at'

export function zielgruppeText(audience: string): string {
  if (audience === 'followers') return 'Follower'
  if (audience === 'selected') return 'Privat'
  return 'Öffentlich'
}

/**
 * Löscht einen fremden Termin (er wird nur als gelöscht markiert, wie in
 * der App). Veranstalter und Teilnehmer bekommen eine Mitteilung.
 */
export async function loescheTermin(supabase: SupabaseClient, termin: Pick<AdminTermin, 'id' | 'creator_id'>): Promise<boolean> {
  const antwort = await supabase.from('events').update({ deleted_at: new Date().toISOString() }).eq('id', termin.id).select('id')
  if (!hatGewirkt(antwort)) return false
  void supabase.functions
    .invoke('send-admin-event-deleted-notification', {
      body: { event_id: termin.id.toLowerCase(), creator_id: termin.creator_id.toLowerCase() },
    })
    .catch(() => {})
  return true
}

export type Teilnehmer = {
  user_id: string
  full_name: string | null
  avatar_url: string | null
  city: string | null
  created_at: string
}

export async function entferneTeilnehmer(supabase: SupabaseClient, eventId: string, userId: string): Promise<boolean> {
  return hatGewirkt(
    await supabase.from('event_participants').delete().eq('event_id', eventId).eq('user_id', userId).select('user_id'),
  )
}

// ── Chat-Moderation ───────────────────────────────────────────────────

export type ChatNachricht = {
  id: string
  event_id: string
  sender_id: string
  sender_display_name: string | null
  sender_avatar_url: string | null
  message_text: string | null
  image_url: string | null
  poll_id: string | null
  created_at: string
}

export const CHAT_SPALTEN =
  'id, event_id, sender_id, sender_display_name, sender_avatar_url, message_text, image_url, poll_id, created_at'

/** Löscht eine Chat-Nachricht endgültig, samt ihrem Bild. */
export async function loescheChatNachricht(supabase: SupabaseClient, nachricht: Pick<ChatNachricht, 'id' | 'image_url'>): Promise<boolean> {
  const antwort = await supabase.from('event_chat_messages').delete().eq('id', nachricht.id).select('id')
  if (!hatGewirkt(antwort)) return false
  if (nachricht.image_url) void loescheBild(supabase, nachricht.image_url)
  return true
}

/** Schreibt als Admin in den Chat eines Termins. */
export async function schreibeChat(
  supabase: SupabaseClient,
  eventId: string,
  adminId: string,
  text: string,
): Promise<ChatNachricht | null> {
  const { data, error } = await supabase
    .from('event_chat_messages')
    .insert({ event_id: eventId, sender_id: adminId, message_text: text, image_url: null })
    .select(CHAT_SPALTEN)
    .maybeSingle()
  if (error || !data) return null
  // Mitteilung an die Teilnehmer. Ist der Admin selbst kein Teilnehmer,
  // lehnt der Server sie ab – die Nachricht steht trotzdem im Chat (so
  // verhält sich auch die App).
  void supabase.functions
    .invoke('send-chat-message-notification', { body: { event_id: eventId.toLowerCase(), message_text: text } })
    .catch(() => {})
  return data as unknown as ChatNachricht
}

// ── Datum ─────────────────────────────────────────────────────────────

const TAG = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const TAG_ZEIT = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** „16.12.2026“ */
export function datum(iso: string): string {
  return TAG.format(new Date(iso))
}

/** „16.12.2026, 19:05“ */
export function datumZeit(iso: string): string {
  return TAG_ZEIT.format(new Date(iso))
}
