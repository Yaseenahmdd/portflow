# Portflow Interface System — Direction E, "Glass Atelier"

## Direction and feel

Portflow is a personal portfolio tracker used mostly as an installed iPhone app, and also on a laptop. It should feel like a native iOS app: instant to open, calm, precise and warm. Financial meaning leads; decoration stays quiet. There is no hero chart: the portfolio value and the holdings lead.

Direction E merges two earlier explorations: the iOS structure and restrained glass of "Glass", and the warm paper, charcoal and per-asset-class colour of "Atelier". The design board is the reference for layouts.

## Colour world

Tokens live in `src/app/globals.css` (`@theme` for light, `html.dark` for dark).

| Role | Light | Dark |
|---|---|---|
| Page | `#f4f1ec` paper | `#12100e` warm charcoal |
| Card | `#ffffff` | `#1e1b18` |
| Elevated / pressed | `#ebe6df` | `#26221e` |
| Text | `#1a1714` | `#f5efe6` |
| Secondary text | `#4f473f` | `#a39a8f` |
| Accent (text, active tab) | `#5b4bd6` | `#c9b8ff` |
| Filled button (white label) | `#5b4bd6` | `#6f5fe6` |
| Gain | `#1e7a35` | `#6ee7a0` |
| Loss | `#b3261e` | `#ff8f8f` |

One colour per asset class, used for dots, allocation and treemap tiles only: ETF `#8b9cff`, Stocks `#ff8a65`, Crypto `#ffc857`, Funds `#5fd3b5`, Cash `#b9ae9f`.

Green and red are semantic, never branding. The accent is scarce.

## Glass: only where content scrolls underneath

- Phone tab bar: docked full width, page colour at about 80% with `blur(20px) saturate(140%)`, a hairline top border, no shadow.
- Top bar: solid at rest; the same light glass fades in only once the page scrolls under it.
- Everything else is solid: cards, header buttons, sheets, the desktop rail.

## Structure

- **Phone and tablet (< 1024px):** a sticky top bar (compact centred title once scrolled, currency, refresh, avatar), an iOS large title that collapses as you scroll, and a docked tab bar with Overview, Holdings, Activity and Earnings.
- **Desktop (≥ 1024px):** a solid icon rail on the left (the four tabs plus History and Sectors, Settings at the foot) and a top bar with the page title, status, currency, refresh, privacy, theme and avatar.
- History and Sectors live in the avatar menu on phones. Settings is in the avatar menu everywhere.
- No swipe between tabs: iOS tab apps don't do it and it clashes with row swipe actions.
- Respect safe areas: `env(safe-area-inset-*)` on the top bar, tab bar and side padding.

## Typography

- System font stack (SF Pro on Apple devices): no web fonts to download.
- Large title 34/41 bold; compact title 17 semibold; tab labels 10 medium.
- Financial values use tabular numbers. `font-mono` is the system monospace.
- Phones use a 14px root size so dense tables fit; inputs stay at 16px so iOS never zooms on focus.

## Depth and geometry

- Borders-only structure; shadows only for temporary overlays (menus, sheets).
- Spacing base 4px. Radius: 24px cards (`.e-card`; older `.dashboard-card` cards share it), 12px treemap tiles and inputs, 16px menus, 28px sheets, full round for pills, logos and avatar.

## Motion and states

- Page changes use a short fade (`<ViewTransition>`, 120ms out, 180ms in); the top bar, tab bar and rail stay still.
- Pressed state is a quick dim (`.app-press`), not a vibration: iOS ignores the Vibration API.
- Popovers and sheets: 150–250ms, transform and opacity only.
- Respect `prefers-reduced-motion` globally.

## Screens

- **Overview:** net worth card (NumberFlow total, today pill, sparkline that opens History, total return with its breakdown), allocation treemap by class (d3-hierarchy squarify, class colours from `src/lib/asset-visuals.ts`), today's movers, then the performance and allocation charts. Desktop is a 12-column bento.
- **Holdings (phone):** search, Group by Class / Platform / Region, grouped rows with logos. Swipe a row left for Edit and Delete (plain pointer events, no animation library). A tap opens the holding sheet (Base UI Drawer) with a price chart and the return breakdown; the page behind shrinks back.
- **Holdings (tablet and desktop):** the sortable table, with logos.
- **Logos:** `/api/logo` fetches them server-side (Parqet for US stocks and ETFs, CoinGecko for listed coins) so the logo services never see the device. Other markets show initials on the class colour, because short symbols there would match the wrong company.

## Speed

- The dashboard draws this device's saved copy at once and syncs with Supabase in the background; an "Updating…" marker shows while it does.
- The service worker (Serwist) precaches the app shell, falls back to the last page after 3 s without network, and never caches `/api`, `/auth` or `/login`.
- Sign-out clears the saved portfolio and the cached pages from the device; the precache of app files stays.
- Recharts, the holding sheet and ExcelJS load after the page paints (`next/dynamic`).
- The React Compiler is on (`reactCompiler: true`).
- `npm run check:bundle` (after a build) fails if a page's up-front JS goes over budget: 245 KiB gzip for login, 300 KiB for dashboard pages, 140 KiB for any single up-front chunk.

## Guardrails

- No hero charts, colourful KPI tile grids or decorative gradients.
- No arbitrary gray or slate literals when a semantic token exists.
- Preserve dense comparison views; do not turn investment tables into marketing cards.
