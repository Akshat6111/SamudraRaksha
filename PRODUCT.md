# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Product (from Step 3.1): Next.js (App Router), TypeScript, Tailwind, MapLibre GL JS with PMTiles, PWA via Serwist, Supabase, FastAPI drift service. Step 3.0 design mockups are static HTML, CSS and JS in `design/`.

## Users

- **Fisherman / boat owner** (`fisher`): on the Andhra Pradesh or Odisha coast, on a cheap Android phone, outdoors in strong sun, at the harbour before and after a trip. Reads a little: few words, very large text, and every status shown by shape, colour and picture as well as words.
- **Control-room operator** (`controller`): on a laptop in an office, opening cases, running drift, planning and assigning searches. Lit office and dim night watch both possible.
- **Search team** (`searcher`): on a phone at sea, offline, one-handed.
- **Family** (`family`), **harbour officer** (`harbour_officer`) and the **public** (evaluation page).

## Product Purpose

A sea-safety platform for Indian fishermen: warn before they go out, raise an alert when a boat is late, and show where the drifting boat most likely is and where to search first. Success is that a late boat is noticed automatically and the search starts in the most probable water.

## Positioning

The search map is a probability cloud from a drift simulation (currents, wind, published leeway coefficients) that updates when a searched area comes back empty or debris is seen.

## Operating Context

Before trip: sea-risk card, then trip registration with crew, harbour, fishing area and expected return. Phones lose signal about 12 to 15 km out, so the last GPS fix is saved before that. Late boat: automatic overdue alert, case opened, drift run, search areas assigned to teams, field reports update the map. Demo region: Bay of Bengal, 12 to 22 N, 79 to 90 E.

## Capabilities and Constraints

- Four languages planned: English, Telugu, Odia, Hindi.
- Everything must stay free: no paid services or card sign-ups.
- Drift runs up to 72 h are evaluated; longer runs carry a warning. A boat's search areas have no coverage check.
- Touch targets at least 44 px, contrast at least 4.5:1.

## Brand Commitments

Name: SamudraRaksha. Palette, type and components are fixed in `docs/DESIGN.md` (direction I); the mockups are in `design/final/`. No separate logo yet.

## Evidence on Hand

- A drift engine in `api/sim/` and evaluation numbers in `docs/EVALUATION.md` (from real NOAA buoys).
- 16 real Andhra and Odisha harbours in `supabase/seed/harbours.csv`.
- No real users, real boats or real incidents. Demo boats, crews and alerts are invented and must be labelled.

## Product Principles

- Honest about what is known: drift accuracy is measured on real buoys, not missing boats; boat wind-push uses US Coast Guard coefficients, not Indian-boat measurements.
- Demo emergencies are replays and say so.
- The sea-risk card is not an official warning and always links INCOIS and IMD.
- Very simple where a fisherman or family reads it, dense where a controller works.
- No claim the evaluation scripts in `ml/` cannot reproduce.

## Accessibility & Inclusion

Low literacy, outdoor glare, cheap small screens, and offline use for search teams. Respect reduced motion.
