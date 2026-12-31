# SamudraRaksha — Architecture

## 1. What the product does (4 stages)
| Stage | What happens | Who uses it |
|---|---|---|
| 1. Before trip | Sea-risk card for a harbour: SAFE / CAREFUL / DANGER from the next 24 h of wave, wind and gust forecast | Fisherman, harbour officer |
| 2. Trip register | Boat registers crew, harbour, fishing area, expected return. Last phone GPS is saved before signal is lost | Fisherman / boat owner |
| 3. Late alert | If the boat is not back by expected return + grace period → automatic OVERDUE alert → case opened | System → harbour officer, control room, family |
| 4. Search (core AI) | Probability map of where the boat is now. Search areas assigned to teams. "Searched, nothing found" / "debris seen" → the map updates | Control room, search teams, nearby fishermen |
| 5. After | Case replay, timeline, response-time stats, public evaluation page | Officials, public, interviewers |

## 2. Roles
| Role | Can do |
|---|---|
| `fisher` (boat owner) | Register boat, start/end trips, see sea-risk |
| `family` | See own boat's trip/case status, report "not back" |
| `harbour_officer` | See all trips from their harbour, confirm returns, escalate |
| `controller` (control room) | Open/close cases, run drift, plan & assign searches, see everything |
| `searcher` (search team) | See assigned area offline, log "searched", report sightings with photo |
| `public` | Public evaluation page, anonymised stats |

There is also an `admin` role with its own page and no access to other people's data.

Demo accounts for every role are seeded. Officers and admin use email and password; fishers, family and searchers use a phone number and code (Supabase test numbers only, as real SMS costs money). New sign-ups are off. The sign-in screen's "Try as…" opens a role's screen on made-up data without signing in.

## 3. System diagram
```
                 ┌─────────────── Vercel (Next.js PWA) ───────────────┐
 Users ─────────▶│ MapLibre + PMTiles map │ role dashboards │ offline SW │
                 └───────┬──────────────────────────────┬─────────────┘
                         │ supabase-js (auth, RLS,      │ HTTPS (JWT)
                         │ realtime)                    ▼
               ┌─────────▼──────────┐       ┌──────────────────────────┐
               │ Supabase (free)    │◀─────▶│ Host: FastAPI drift API   │
               │ Postgres+PostGIS   │ jobs  │ - particle drift sim      │
               │ Auth, RLS          │ table │ - ML current correction   │
               │ Realtime           │       │ - Bayesian search update  │
               │ Storage (photos,   │       │ - search-plan optimiser   │
               │  pmtiles, forcing) │       └──────────────────────────┘
               │ pg_cron (overdue)  │                 ▲
               │ Edge Fn (web push) │                 │ reads forcing files
               └─────────▲──────────┘                 │
                         │ upload daily forcing       │
               ┌─────────┴─────────────────────────────┘
               │ GitHub Actions (cron): Copernicus currents, Open-Meteo wind
               │ for the Bay of Bengal box → compact .npz → Supabase Storage
               └──────────────────────────────────────────────────────
 Laptop (ml/): NOAA GDP buoys + Copernicus currents + wind → train + evaluate → model file → api/
```

## 4. Data sources (all free)
| Data | Source | Use | Notes |
|---|---|---|---|
| Real drifting buoys | NOAA Global Drifter Program on AWS Open Data, bucket `noaa-oar-hourly-gdp-pds` (anonymous). Read with `xarray`+`s3fs` | Training + **evaluation ground truth** | Hourly product ends Oct 2022 (box data: Dec 2021); a 6-hourly file reaches mid-2025 with few buoys. Keep `drogue_lost_date`: undrogued buoys are pushed by wind more (closer to a boat) |
| Historical currents (hourly, from 2020-11) | **Copernicus Marine SMOC** `cmems_mod_glo_phy_anfc_merged-uv_PT1H-i`, variables `utotal`, `vtotal` (current + tide + Stokes drift), surface | Comparison only, Dec 2020 – Dec 2021 | Free account, no quota. Analysis/forecast archive, not a reanalysis |
| Historical currents (daily, 1993+) | Copernicus GLORYS `cmems_mod_glo_phy_my_0.083deg_P1D-m`, `uo`, `vo` | **Training and evaluation source** | Daily means, so no tides. Whole padded box, May 2005 – Jun 2025. Credit Copernicus Marine |
| Live currents (forecast) | Copernicus global analysis-forecast `cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m`. Backup: Open-Meteo Marine | Live drift | Closer to the GLORYS training data than Open-Meteo (`ml/check_live_current.py`). Free account. Credit Copernicus Marine |
| Wind 10 m (history) | Copernicus `cmems_obs-wind_glo_phy_my_l4_0.125deg_PT1H` (0.25° product before 2007) | Leeway + features | Hourly ERA5 corrected with satellite scatterometers, "stress-equivalent" wind, averaged to 0.5°. Credit Copernicus Marine |
| Wind (forecast) | Open-Meteo Forecast API, model `ecmwf_ifs025` | Live drift | Daily GitHub Action, 0.5° grid, about 3,000 counted calls |
| Sea-risk forecast | Open-Meteo Marine (`ecmwf_wam`, `meteofrance_wave`) and Forecast API (`ecmwf_ifs025`, `gfs_global`) | Sea-risk card | GitHub Action every 6 h, 48 points at sea (`ml/sea_points.py`). CC BY 4.0: credit Open-Meteo and the model providers |
| Boat wind-push (leeway) | OpenDrift `OBJECTPROP.DAT` (US Coast Guard, Allen & Plourde 1999 / Allen 2005) | Boat drift on top of current | e.g. "Fishing vessel, general" DWL slope 2.47% of wind |
| Base map | Our own PMTiles: coastline from a Protomaps build (OpenStreetMap, to zoom 9) and sea depth from AWS Terrain Tiles, in the public Supabase bucket `map` (`web/scripts/build_tiles.py`) | Online map; offline in Step 3.6 | Attribute OSM and Terrain Tiles |
| Harbours | OpenStreetMap (`harbour`, `fishing` tags) + manual list of ~15 Andhra/Odisha fishing harbours | Trip start points | |

## 5. Core algorithms
### 5.1 Drift model (per particle, time step 60 min, as evaluated)
```
v_particle = current(x,t) + leeway(wind(x,t), boat_type) + noise   [+ ml_correction with 24 h of drifting fixes]
ml_correction inputs for a boat: past velocity and error with the boat's average extra wind push removed
```
- `leeway`: downwind = slope·W + offset; crosswind = ±(slope·W + offset), half the particles on each side, switching with probability 0.04 per hour; each particle also draws coefficient noise from the table's std.
- Code: `api/sim/`, installed as a package and used by both `ml/` and the API, so the evaluation and the product run the same physics. It depends on numpy, scipy and LightGBM and has nothing host-specific.
- `ml_correction`: LightGBM models trained on buoys to predict (buoy velocity − model current − buoy windage). Both use day of year, current u/v, wind u/v and the drogue flag (false for a boat). The with-track model adds the last-24 h velocity, hours since the last fix and the last-24 h error of current + windage. Features and settings are in `api/models/settings.json`. **On the test split only the with-track model beat its baselines, so the product uses physics alone unless fixes taken while drifting span at least 24 h.**
- The AI with boat leeway passed an indirect check on validation years (`docs/EVALUATION.md`, Step 1.7). It has not been tested on a real boat, and boat search areas have no coverage check.
- Particle noise: a slowly changing velocity error per particle (strength and memory time fitted on validation), in place of an independent random walk.
- Uncertainty of the start point: a point (last GPS) or a polygon (planned fishing area), sampled uniformly.
- **AI speed:** for one boat the correction depends only on place and time, so it runs once an hour on 1/12° grid points next to particles and is interpolated. On 48 validation cases at 48 h this moved the cloud centre 0.07 km and changed the 90% area by 0.06% (medians, `ml/07_engine_check.py`).
- **With-track rules** (`sim/track.py`): only the latest unbroken run of drifting fixes counts; it must span 24 h, have a fix within 1.5 h of 24 h before the last one, and the drift must start at the last one.
- Over 72 h: physics only, with a "not evaluated beyond 72 h" warning. A drift asked for without a length is 72 h, or for an older live case long enough to reach the present; over 240 h it is refused.
- **Unknown start time** (a late trip with no GPS fix): each particle starts at a random whole hour between departure and the expected return, and stays put until then. The hours, and the 72 h rule, count from the earliest possible start. The AI is not used. This is a modelling assumption that has not been evaluated.
- N = 5,000 particles by default. On the development laptop a 72 h run takes 0.8 s (physics) or 2.3 s (AI) with a peak of 137 MB (`api/benchmark.py`). On Render free, a whole job from request to map takes a median 10 s (physics) or 18 s (AI) over 3 runs (`api/cloud_demo.py`).

- **API** (`api/main.py`, `api/service/`): one process with one worker thread. A drift is a queued job; its particle paths are saved, so later searches update exactly the cloud that was shown. Weights are rebuilt on every read from all the case's searches and sightings, which have client-made ids so a retry is not counted twice. Login is the Supabase token; the role comes from `profiles`. All endpoints need `controller`, except `/health` and `/live` (public) and `/search/update` (also a `searcher` whose team is assigned to the case). `/search/withdraw` takes a wrong report out of the map; it stays in the database, the database itself writes the audit log, and resending it does not bring it back. Jobs, cases and reports are in Postgres (`service/postgres_store.py`, jobs claimed with `FOR UPDATE SKIP LOCKED`); particle paths are in the private Storage bucket `drift-results`, with the local disk as a cache. Without `DATABASE_URL` everything is kept in memory, for tests.

- **Forcing file** (`api/jobs/`, `.github/workflows/forcing.yml`): a daily job puts 14 past days, today and 6 days ahead into `forcing_latest.npz` in the private bucket `forcing`. A file with gaps, missing values, unbelievable speeds or over 20 MB is not uploaded. The API loads it at startup and every 6 h (`FORCING_PATH` overrides). The same job deletes old drift results, keeping the latest 3 finished runs of each case.
- **Live forcing differs from training:** the wind is a forecast (ECMWF) and not the satellite-corrected ERA5 used in training. Past days are archived forecasts too. Currents are daily means, so no tides.

### 5.2 Probability map
- Bin particles into a 2 km grid, smoothed by one cell → probability per cell (POC). The 50% / 90% areas are the most probable cells. Store as GeoJSON/vector of cells with p > threshold. Show 50% / 90% containment outlines.

### 5.3 Search update (Bayesian, like the US Coast Guard's SAROPS)
- A searched polygon with probability of detection POD (the planner gives 1 − exp(−effort / area) for its own rectangles): for particles inside, `w ← w·(1−POD)`; renormalise.
- Sighting of debris at point P at time t: reweight whole particle paths by a Gaussian (5 km) around P at t, so every later map follows.

### 5.4 Search plan (greedy, explainable)
- Inputs: teams (speed, hours on scene, sweep width; travel time is not counted). Effort = speed × hours × sweep width. Greedily pick the team and rectangle with the highest probability of success per hour, remove that probability and repeat. Output: per-team area + "expected probability of success". The map is smoothed by one cell, which makes a small rectangle's expected success a little low.

## 6. Database (Supabase / PostGIS)
Schema in `supabase/migrations/`, seed in `scripts/seed.py`.

| Table | Holds |
|---|---|
| `profiles` | role and officer's harbour, one per login; new sign-ups are `public` |
| `harbours`, `boats`, `boat_family` | 16 harbours (OpenStreetMap town or village points, not harbour mouths), boats, who may follow a boat |
| `trips`, `trip_fixes` | trips and **every** GPS fix, marked if taken while drifting; the last fix is read from here |
| `cases`, `jobs` | missing boats (start point or area) and the drift queue |
| `teams`, `team_members`, `assignments` | which search team has which case |
| `search_sorties`, `sightings` | field reports, with who sent them and any withdrawal |
| `sea_forecasts` | one row per harbour: hourly waves, wind and gusts for the sea-risk card |
| `audit_log` | withdrawals, closed and reopened cases, family reports; append-only |
| `alerts`, `push_subscriptions` | one row per person and piece of news; the browsers to push to |

**Row-level security** applies to the website, which uses the signed-in user's token. A fisher sees their own boats, a family the boat they follow (no search reports), an officer their harbour, a searcher what their team is assigned, a controller everything, a visitor only harbours. Field reports and jobs can be written only through the API. The API connects as the database owner, so RLS does not limit it; its own role checks do. Tests: `supabase/tests/`.

### 6.1 Late boats and alerts
- `pg_cron` runs every 5 minutes. A trip `at_sea` past expected return + `grace_min` (default 30) becomes `overdue`.
- A trigger on the trip's status does the rest, so an officer escalating by hand behaves like the timer. It opens a case and alerts the owner, the family, that harbour's officers and all controllers.
- The case starts at the last GPS fix. With none it starts in the planned fishing area, or within 20 km of the harbour (marked as a rough guess), with an unknown start time.
- A trip marked `returned` or `cancelled` sends that news to everyone told it was late. The case stays open until the controller closes it, and a cancelled trip can still send GPS fixes until then.
- New alerts ask the `send-push` Edge Function (`pg_net`, with a token kept in Vault) to send Web Push at once. The 5-minute check asks again for anything undelivered: at most 5 tries, for 24 hours.
- Subscription addresses are limited to the Google, Mozilla, Apple and Microsoft push services.
- A family member can report a problem (`report_problem`, logged in `audit_log`). Before the due time it opens a case marked `family_concern` and sends a `concern` alert while the trip stays `at_sea`; after it, the trip becomes `overdue` at once. A boat that then becomes late keeps the same case.

### 6.2 The control room and search teams
- The website reads Supabase as the signed-in person. Realtime says which table changed and the screen reloads; a 30 s reload is the backup.
- `GET /drift/{id}/frames` gives the 50% and 90% areas (the grid's own cell edges) for the whole run, with the reports in force: every hour up to 72 h, every 6 h beyond. `?hour=N` gives one, so the hour on screen updates first.
- `send_plan()` replaces a case's zones in one step. A report over the same area marks the zone searched; withdrawing it reopens the zone.
- `close_case()` and `reopen_case()` are for controllers and are logged. Closing also ends the trip, so the usual news goes to everyone told it was late; cancelling a family-concern case leaves a boat that is not late at sea.
- `/team` is the searcher's screen (6.4). A sweep's GPS path goes to `sweeps` and is drawn on the controller's map; it does not change the drift probabilities. A sighting's photo goes to the private `sightings` bucket and is read through a one-minute signed link.

### 6.3 The website on a phone
- A web manifest and icons let the site be added to the Home Screen; an iPhone offers Web Push only then. The one service worker (`app/sw.ts`, built by Serwist) handles push and offline use.
- GPS is sent only while the page is open. Fixes that could not be sent wait on the phone.
- The browser calls `/drift-api/*` on the site's own address; a route handler passes only the API's known calls to its fixed host, with the sign-in token and no cookies. No CORS entry is needed.
- A fix newer than an open case's start moves the start to it, under power or drifting, and ends an unknown-start window. Controllers are alerted at most once in 30 minutes per case, but at once for the first news of drifting. No drift is run by itself: the old map stays until a controller runs it again, and reports dated before the new start are left out of the new map with a warning.

### 6.4 The search team with no signal
- **What every phone keeps:** only the "No connection" page, its own files and a small icon. A fisher's or family member's first visit sends 0.39 and 0.37 MB (measured with `web/e2e/download-size.spec.ts`; map tiles and data not counted).
- **Page:** when a zone is saved, the team page stores its HTML and every file it has used, with the map library and its worker, from the browser's cache where possible. It counts as saved only when all are there, and the last good copy stays until a new one is complete. Offline, `/team` is served from that copy, `/home` redirects to it and other pages show `/offline`.
- **Map:** the two PMTiles files are tens of megabytes, so only the byte ranges covering the zone and its surroundings are saved (IndexedDB). The map cannot be moved past that area.
- **Reports:** written to IndexedDB first, then sent one at a time: sightings and searched zones through the API, sweep paths and photos straight to Supabase under row-level security. Ids are made on the phone, so a repeat changes nothing. A report is marked sent only after the server says so; a refused one stays, with the reason. A photo goes after its sighting.
- **Sending needs the page open.** iPhones have no Background Sync, so none is used.
- Signing out removes the saved page, zone and map. Unsent reports stay, under that person's id.

### 6.5 Buoy replay
- `ml/08_replays.py` drifts real test-split buoys with the frozen with-track model, the buoy's own wind push and historical forcing, checks 200 cases, and writes 6 buoys to `web/public/replay/`.
- `/replay` is public and only plays these files back: no sign-in, database or drift API. Map tiles are the same public files as elsewhere.

### 6.6 The sea-risk card
- `.github/workflows/sea-risk.yml` runs `api/jobs/sea_risk.py` every 6 hours. For each harbour it takes, hour by hour, the highest value of two models at three points at sea, for 72 hours, and replaces all 16 rows in one request. Anything missing or unbelievable and nothing is saved.
- Signed-in users can read `sea_forecasts`; only the job writes it.
- The website decides the level (`web/lib/sea/risk.ts`) from the next 24 hours. A forecast over 12 hours old, too short or with a gap gives no level. Thresholds and their sources: `docs/DECISIONS.md`. **Not an official warning.**

## 7. Free-tier limits and how we stay inside them
| Service | Limit | Our use |
|---|---|---|
| Render free, Singapore (API host now, `render.yaml`) | 512 MB RAM, 0.15 CPU on the dashboard (0.1 in the docs), sleeps after 15 min idle, no memory graph | Peak 194 MB on the laptop, not measured on the host; woke in 28 s once; the UI shows a "waking up" banner and job progress |
| Oracle Cloud Always Free, Mumbai (planned, after Vercel) | Limits to be checked when the move is planned | Not in use. The Heroku files in the repo are unused |
| Supabase free | 500 MB DB, 1 GB storage, 5 GB egress, pauses after 1 week idle, 200 realtime clients | Daily Action writes → never idle; PMTiles extract < 200 MB |
| Vercel Hobby | non-commercial, 100 GB transfer | Fine |
| Open-Meteo | 10,000 calls/day non-commercial; each location and each 14 days counts as a call | Forecasts, plus a small one-off ERA5 comparison |
| Copernicus Marine | No quota; free account; credentials in GitHub Secrets if a job needs it | Surface level of the padded box only, chunk-aligned tiles, cache every file (about 2.1 GB on disk) |
| GitHub Actions | free on public repos; scheduled jobs stop after 60 days with no repo activity | Keep committing; re-enable if needed |
