# Approved design (direction I)

`final/` holds the static mockups approved at Gate 3.0. The rules are in [`docs/DESIGN.md`](../docs/DESIGN.md).
These are mockups, not the app: every boat, crew, alert and team in them is invented.

## Open them
From the project folder:

    python -m http.server 8765 --directory design/final

then open `http://127.0.0.1:8765`. The maps, map library and fonts load from the internet.

## Folders
| | |
|---|---|
| `final/*.html` | one page per screen (list in `docs/DESIGN.md`) |
| `final/lib/` | Lucide icons |
| `final/data/` | data the pages draw, written by the scripts |
| `final/scripts/` | data builders, ocean art, tests, browser checks |
| `final/screenshots/` | each page at 1440 and 390 px |

## What is real
- Drift clouds, areas and search plans: our engine (`api/sim`) on GLORYS currents and
  satellite-corrected wind.
- The replay page and the landing page's results: real NOAA drifting buoys and
  `docs/EVALUATION.md`. Buoys, not missing boats.
- Coastline (Natural Earth), sea depth (GLORYS static grid), harbour positions
  (`supabase/seed/harbours.csv`).

## What is invented
Boats (`DEMO-xxx`), people, phone numbers, alerts, teams and their speeds, the sea conditions on the
phone screens. Telugu, Odia and Hindi wording is an unreviewed draft.

## Rebuild and check
Needs the downloads in `ml/data/` (see `ml/`).

    ml/.venv/Scripts/python design/final/scripts/build_data.py     # physics case
    ml/.venv/Scripts/python design/final/scripts/build_tide.py     # demo case, result numbers
    ml/.venv/Scripts/python design/final/scripts/build_replays.py  # buoy replays
    ml/.venv/Scripts/python design/final/scripts/make_art.py       # ocean art
    ml/.venv/Scripts/python design/final/scripts/make_flow.py      # moving current lines
    ml/.venv/Scripts/python design/final/scripts/make_coast.py     # coastline backdrop
    ml/.venv/Scripts/python -m pytest design/final/scripts

`check_final.js` (layout, labels, touch targets, console, reduced motion, map failure) and
`check_review.js` (keyboard, drawer, clocks) and `check_speed.js` (frames a second, live maps) are
Playwright functions; serve the folder first.

## Credits
Coastline: Natural Earth (public domain). Currents, wind and depth: E.U. Copernicus Marine Service
Information. Buoys: NOAA Global Drifter Program. Map tiles: OpenFreeMap and OpenStreetMap
contributors; Terrain Tiles on AWS Open Data. MapLibre GL JS (BSD). Icons: Lucide (ISC). Fonts:
Instrument Sans, Geist, Noto Sans (SIL OFL), via Google Fonts. Harbours: OpenStreetMap contributors.
