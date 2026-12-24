# beActive – Website

Next.js 16 (App Router, Tailwind v4), gehostet bei Vercel unter www.beactiveapp.de.

## Entwickeln

```bash
npm install
npm run dev
```

Dann http://localhost:3000 öffnen. Env-Variablen stehen in `.env.example` beschrieben; echte Werte gehören in `.env.local` (nicht eingecheckt).

## Store-Links

Die App ist seit dem 19.11.2026 auch in der EU im App Store. `IM_APP_STORE` in `lib/site.ts` steht deshalb auf `true`, und die Website zeigt die Launch-Version: Store-Badges in Hero, Navigation, Footer und Abschluss, QR-Code auf dem Desktop, feste Store-Leiste am Handy, „In der App öffnen“ in jedem Termin, FAQ-Texte für „ist verfügbar“. Auf `false` gestellt zeigt sie wieder die Version vor dem Start (Warteliste).

| Variable | Wirkung |
| --- | --- |
| `NEXT_PUBLIC_APP_STORE_URL` | überschreibt den Link aus dem Code (Vercel: Project Variable, Production-Haken, danach Redeploy) |
| `NEXT_PUBLIC_PLAY_STORE_URL` | leer: „Bald bei Google Play“ (ausgegraut); gesetzt: Google-Play-Badge klickbar |

Vorschau der alten Version vor dem Start: `?vorschau=warteliste` an die Adresse hängen. Das wird nur im Browser ausgewertet.

## Aufbau

- `app/layout.tsx` – Schriften, Metadaten, gemeinsamer Header und Footer
- `app/globals.css` – Design-Tokens (Farben, Schriften) und gemeinsame Klassen (`btn`, `eyebrow`, `card`, `field`, …)
- `components/site/` – Header, Footer, Store-Badges, Seitenkopf, Launch-Kontext
- `components/home/` – Startseite mit Live-Terminen (`EventsSection`)
- `lib/events.ts` – Termine aus Supabase (`get_website_events`), `lib/event-format.ts` – Darstellung und Rubriken
- `lib/site.ts` – zentrale Fakten (Adressen, Launch-Schalter)
- `app/api/` – Formular-Mailversand (mit einfacher Bremse je Absender, `lib/ratelimit.ts`), Kalender-Download und `/api/status` (Gesundheitscheck ohne Einzelheiten)
