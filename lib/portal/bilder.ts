// Bilder hochladen und anzeigen. Die Speicher-Ordner („Buckets“) bei Supabase
// sind privat: Hochladen darf jedes Konto nur in den eigenen Ordner, und zum
// Anzeigen braucht es eine kurzlebige, signierte Adresse. In der Datenbank
// steht trotzdem die Adresse in der „public“-Form – so macht es die App, und
// sie wandelt sie beim Anzeigen genauso um.

import type { SupabaseClient } from '@supabase/supabase-js'

const LOGO_BUCKET = 'profile-avatars'
const BILDER_BUCKET = 'business-images'
const NACHRICHTEN_BUCKET = 'direct-message-images'

/**
 * Verkleinert ein Bild und speichert es als JPEG. Handyfotos sind oft 5–10 MB
 * groß; nach dem Verkleinern bleiben wenige hundert Kilobyte.
 */
export async function alsJpeg(datei: File, maxKante: number, qualitaet = 0.85): Promise<Blob> {
  const bild = await createImageBitmap(datei)
  const faktor = Math.min(1, maxKante / Math.max(bild.width, bild.height))
  const breite = Math.max(1, Math.round(bild.width * faktor))
  const hoehe = Math.max(1, Math.round(bild.height * faktor))
  const canvas = document.createElement('canvas')
  canvas.width = breite
  canvas.height = hoehe
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Bild ließ sich nicht verarbeiten')
  // Weißer Grund, damit durchsichtige PNG-Logos nicht schwarz werden.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, breite, hoehe)
  ctx.drawImage(bild, 0, 0, breite, hoehe)
  bild.close()
  return new Promise((ok, fehler) => {
    canvas.toBlob((blob) => (blob ? ok(blob) : fehler(new Error('Bild ließ sich nicht speichern'))), 'image/jpeg', qualitaet)
  })
}

/** Lädt das Logo hoch und gibt die Adresse für `profiles.avatar_url` zurück. */
export async function ladeLogoHoch(supabase: SupabaseClient, userId: string, datei: File): Promise<string> {
  const blob = await alsJpeg(datei, 1024)
  const pfad = `${userId.toLowerCase()}/avatar-${Math.floor(Date.now() / 1000)}.jpg`
  const { error } = await supabase.storage
    .from(LOGO_BUCKET)
    .upload(pfad, blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' })
  if (error) throw error
  return supabase.storage.from(LOGO_BUCKET).getPublicUrl(pfad).data.publicUrl
}

/** Lädt ein Bild zu einem Termin hoch und gibt die Adresse für `events.event_images` zurück. */
export async function ladeTerminBildHoch(supabase: SupabaseClient, userId: string, datei: File): Promise<string> {
  const blob = await alsJpeg(datei, 1600)
  const pfad = `events/${userId.toLowerCase()}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(BILDER_BUCKET)
    .upload(pfad, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' })
  if (error) throw error
  return supabase.storage.from(BILDER_BUCKET).getPublicUrl(pfad).data.publicUrl
}

/**
 * Lädt ein Foto vom Betrieb hoch (Galerie im Profil) und gibt die Adresse für
 * `profiles.business_images` zurück. Gleicher Speicher wie die Termin-Bilder,
 * aber im Unterordner „profiles“ – so legt es auch die App ab.
 */
export async function ladeBetriebsfotoHoch(supabase: SupabaseClient, userId: string, datei: File): Promise<string> {
  const blob = await alsJpeg(datei, 1600)
  const pfad = `profiles/${userId.toLowerCase()}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(BILDER_BUCKET)
    .upload(pfad, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' })
  if (error) throw error
  return supabase.storage.from(BILDER_BUCKET).getPublicUrl(pfad).data.publicUrl
}

/**
 * Lädt ein Bild für eine Nachricht hoch. Der Ordner ist die Unterhaltung, der
 * Dateiname beginnt mit dem eigenen Konto – daran prüft der Speicher, wer
 * hochladen und wer das Bild später sehen darf (nur die beiden Beteiligten).
 */
export async function ladeNachrichtenBildHoch(
  supabase: SupabaseClient,
  unterhaltungId: string,
  userId: string,
  datei: File,
): Promise<string> {
  const blob = await alsJpeg(datei, 1600, 0.8)
  // Zeit plus ein paar Zufallszeichen: Zwei Fotos in derselben Sekunde
  // (Web und App gleichzeitig) dürfen sich nicht denselben Namen teilen.
  const zufall = crypto.randomUUID().slice(0, 8)
  const pfad = `${unterhaltungId.toLowerCase()}/${userId.toLowerCase()}-${Math.floor(Date.now() / 1000)}-${zufall}.jpg`
  const { error } = await supabase.storage
    .from(NACHRICHTEN_BUCKET)
    .upload(pfad, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' })
  if (error) throw error
  return supabase.storage.from(NACHRICHTEN_BUCKET).getPublicUrl(pfad).data.publicUrl
}

/** Zerlegt eine gespeicherte Bild-Adresse in Bucket und Pfad. */
function zerlege(adresse: string): { bucket: string; pfad: string } | null {
  const treffer = adresse.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?]+)/)
  if (!treffer) return null
  return { bucket: treffer[1], pfad: decodeURIComponent(treffer[2]) }
}

/** Aus der gespeicherten Adresse eine, die der Browser eine Stunde lang laden darf. */
export async function signierteAdresse(supabase: SupabaseClient, adresse: string): Promise<string | null> {
  const teile = zerlege(adresse)
  if (!teile) return null
  const { data, error } = await supabase.storage.from(teile.bucket).createSignedUrl(teile.pfad, 3600)
  if (error || !data) return null
  return data.signedUrl
}

/** Räumt ein ersetztes Bild weg. Klappt das nicht, bleibt es einfach liegen. */
export async function loescheBild(supabase: SupabaseClient, adresse: string): Promise<void> {
  const teile = zerlege(adresse)
  if (!teile) return
  await supabase.storage.from(teile.bucket).remove([teile.pfad])
}

export const ERLAUBTE_BILDER = 'image/jpeg,image/png,image/webp'
