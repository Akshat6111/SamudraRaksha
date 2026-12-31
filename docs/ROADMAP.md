# SamudraRaksha — Build Roadmap

**Budget:** ~4 weeks × 6+ hours/day. **Demo region:** Andhra Pradesh + Odisha coast (Bay of Bengal), box `lat 12–22 N, lon 79–90 E`.
**Rule:** finish every 🟥 MUST step before any 🟦 EXTRA step. Stop at every 🛑 gate and wait for Akshat.

Legend: 🟥 MUST (core, never skip) · 🟦 EXTRA (only if on schedule) · 🛑 ASK AKSHAT · ✅ Done when · 🔁 Fallback

---

## Week 0 — Day 1: prove the data works (½ day)

### Step 0.1 🟥 Accounts + git identity (done by hand)
- Create free accounts, **no credit card**: GitHub, Supabase, Vercel, Render.
- Set **your own** git identity in this repo: `git config user.name "Your Name"` and `git config user.email "the email on your GitHub account"`.
- Turn on the project's checks: `pip install pre-commit` then `pre-commit install --hook-type pre-commit --hook-type commit-msg`.
✅ Akshat confirms the accounts are open. `git config user.name` shows his name. A test commit whose message contains an AI attribution line is **rejected**, and a message like `chore: test` is accepted (then undo it with `git reset --soft HEAD~1`).

### Step 0.2 🟥 Run the data check
```
cd phase0 && python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python check_data.py
```
It checks (and saves the leeway table to `ml/OBJECTPROP.DAT`): (a) NOAA buoy data opens from AWS anonymously and has Bay of Bengal buoys, (b) Open-Meteo currents for a Bay of Bengal point, (c) Open-Meteo ERA5 wind history, (d) Open-Meteo wave forecast, (e) the OpenDrift leeway table.
✅ All five lines print `OK`.
🔁 (a) fails → try `clouddrift.datasets.gdp1h()`; if that fails too → NOAA ERDDAP `drifter_hourly_qc` CSV for the box. (b) fails → Copernicus Marine (free registration). (e) fails → copy the 3 rows we use (FISHING-VESSEL-1, SKIFF-1, SKIFF-3) by hand into `ml/leeway.csv`.
🛑 **Gate 0:** show the output. Don't continue until every line is OK or has a fallback that works.

---

## Week 1 — Data + AI (the proof). Days 2–7

### Step 1.1 🟥 Repo skeleton
- Create the project folders (`ml`, `api`, `web`, `supabase`, `.github/workflows`), a root `README.md` (placeholder) and `.env.example`. (`.gitignore`, `ruff.toml`, `.editorconfig` and `.pre-commit-config.yaml` already exist; keep them.)
- Push to a **public** GitHub repo `samudraraksha` (public = free Actions minutes).
✅ Repo exists on GitHub; `git status` clean.

### Step 1.2 🟥 Download buoys → `ml/data/buoys_bob.parquet`
- Script `ml/01_get_buoys.py`: open GDP from anonymous S3, keep the box `lat 5–23, lon 78–99` (wider than the demo box, for more training data). Two files, never merged: hourly 2005 → 2021 (`buoys_bob.parquet`, training and main test; the product runs to Oct 2022 but its box data stops on 1 Dec 2021) and 6-hourly Nov 2022 → 2025 (`buoys_bob_recent_6h.parquet`, replays and a small extra check; few buoys).
- Keep columns: `id, segment_id, time, lat, lon, ve, vn, drogue_lost_date`, plus NOAA's `gap_h` (hourly only). Add `drogued = time < drogue_lost_date`; a missing date counts as drogued, NOAA's 1970-01-01 as undrogued.
- Hourly: 1 h grid, split at gaps > 3 h. 6-hourly: keep the 6 h step, split at gaps > 12 h. Drop segments < 72 h.
✅ Prints the number of buoys, segments, and hours per year. Expect hundreds of buoys; if < 50 → 🛑 ask.

### Step 1.3 🟥 Download forcing history → `ml/data/forcing/`
- Script `ml/02_get_forcing.py` (`--part currents|wind|smoc|wind_check`), all from **Copernicus Marine** with the `copernicusmarine` toolbox, `arco-time-series` service:
  1. **Currents:** **GLORYS daily** (`uo`, `vo`, surface) for all training years, the whole padded box (lat 3.5–24.5, lon 76.5–100.5) once, in tiles aligned to the server's chunks. Hourly SMOC (`utotal`, `vtotal`) only around the buoys on the overlap (Dec 2020 – Dec 2021), as a comparison.
  2. **Wind:** hourly 10 m wind from `WIND_GLO_PHY_L4_MY_012_006` (ERA5 corrected with scatterometers): 0.25° before 11 Jan 2007, 0.125° after, both block-averaged to 0.5°.
  - Open-Meteo is not used for history: its weighted limits made the 0.5° wind download about 22 days.
  - `--dry-run` prints our own estimate from chunk sizes (the toolbox's figure counts uncompressed values). Resumable per tile, temp files deleted after each tile, 8 GB kept free, dataset versions recorded in `data/forcing/manifest.json`.
  - `ml/check_forcing.py` reproduces the comparison numbers.
- Keep the tiles as NetCDF cubes (`time, lat, lon`); `ml/forcing.py` provides `Cube.sample(lat, lon, time)` with bilinear space + linear time interpolation. A GLORYS daily mean is placed at 12:00 of its date. Land cells take the nearest sea value.
✅ `pytest ml/tests` checks that a grid point returns the stored value, that sea cells never have gaps, and that every buoy position gets a current and a wind value (the box includes land, so "no NaNs in the box" can't hold).
🔁 SMOC history starts 2020-11, so it overlaps the hourly buoys only from Dec 2020 to Dec 2021 (few buoys). Daily GLORYS misses tides and short-lived motion; say so in the README.

### Step 1.4 🟥 Build forecast cases → `ml/data/cases.parquet`
- `ml/build_cases.py`, then `ml/check_cases.py` for the numbers behind the rules.
- Drop hourly rows whose position-implied speed is above 3 m/s and rebuild the tracks, repeating until none are left (154 rows in three passes). The result is `data/buoys_clean.parquet`, which later steps read.
- `gap_h` is the time between the real fixes around a row. Rows with `gap_h > 3` stay inside tracks, but a case is dropped if its start or a truth position has one.
- From buoy segments, start a case every 6 h: start position + time; truth positions at +24, +48, +72 h; position 24 h earlier (may be missing).
- Split **by year**: train 2005–2015, validation 2016–2018, test 2019–2021. A buoy belongs to the latest split it reaches; its earlier cases are dropped, so every test buoy is unseen in training. Report the undrogued and demo-box subgroups too. The recent 6-hourly file is only a small extra check, reported separately.
✅ Prints case counts per split and confirms no buoy ID overlaps across splits.

### Step 1.5 🟥 Baselines (`ml/03_baselines.py`)
Compute for each test case the error (km) at 24/48/72 h and the **area needed to contain the truth** (km²), defined as π × error²: the circle searched outward from the forecast until the buoy is reached. Report its median and 90th percentile.
1. **Circle:** stays at the start point, error grows with time.
2. **Current only:** moved by the GLORYS current (one path: a symmetric cloud has the same centre).
3. **Current + windage:** plus a single windage fraction fitted on train (3a), and one fraction per drogue state (3b).
4. **Persistence:** keeps the last-24 h velocity (only when a track exists).
✅ Table saved to `docs/EVALUATION.md` with bootstrap confidence intervals (resample by buoy), with the undrogued and demo-box subgroups shown separately.

### Step 1.6 🟥 AI correction model (`ml/04_train.py`)
- Target: the hourly residual velocity = buoy velocity − current − fitted windage·wind.
- Features: lat, lon, sin/cos day-of-year, current u/v, wind u/v, drogued flag, and (track model only) last-24 h mean velocity.
- To test: GLORYS current near 15 m depth as a feature for drogued buoys (their fitted wind fraction on the surface current is negative). Needs a new download; keep it only if it helps on the validation years.
- LightGBM, two models (`no_track`, `with_track`), early stopping on the validation years from 1.4. Save as text files `api/models/*.txt` (< 5 MB each).
- Ensemble drift: particles move with current + correction + windage + a random walk whose size is fitted on the validation years so that the 90% area contains the truth ≈ 90% of the time (calibration).
✅ On the **test years**, report the same table as 1.5 plus: "found within X km²" and 50%/90% containment coverage. **Gate 1 definition** (test split, median area at 48 h; "beats" = the 95% buoy-bootstrap interval of AI − baseline lies entirely below 0):
  1. On all test cases, the **no-track** model beats **3b**, the better windage baseline (1,906 km²).
  2. On the 26,652 cases with a past track, the **with-track** model beats both **3b** (1,908 km²) and **persistence** (1,632 km²). Persistence is in the bar because it beat 3b there (difference −275, interval −489 to −2).
  If any of these fails → 🛑 ask (try: drop features, fit per season, or present the honest result).
**Outcome (23 Dec 2026):** no-track failed condition 1; with-track passed condition 2 (`docs/EVALUATION.md`). Lat/lon, the 15 m current, Stokes drift, smoothed targets and coast/depth did not earn a place.
🛑 **Gate 1:** show the evaluation table. Akshat decides which numbers go on the website.

### Step 1.7 🟥 Boat leeway layer
- `ml/leeway.py`: read OBJECTPROP rows for FISHING-VESSEL-1 (default), SKIFF-1 (small outboard boat), SKIFF-3 (swamped/capsized).
- Unit test: 10 m/s wind for 24 h → downwind distance ≈ slope × 10 m/s × 86,400 s (+ offset).
- For boats: velocity = current + **boat leeway** (replaces buoy windage). Add the with-track AI correction only when fixes taken while drifting span at least 24 h (Gate 1). The correction was trained on top of buoy windage, so using it with boat leeway is untested; say so. Write the reason in `docs/DECISIONS.md`.
✅ Tests pass. A plot `docs/img/leeway_demo.png` shows buoy vs boat spread for the same case.
**Outcome (23 Dec 2026):** the AI with boat leeway passed a rule fixed beforehand on validation years, with its track inputs made buoy-equivalent (`docs/EVALUATION.md`). No real boat data was available.

### Step 1.8 🟦 Real-incident sanity check
- Collect 5–10 news cases (Andhra/Odisha/Bay of Bengal) with a last-known area and a found location + dates. Put them in `ml/data/news_cases.csv` with source links.
- Run the boat drift; report whether the found spot fell inside the 50%/90% areas. Small sample: call it a "sanity check", not accuracy.

---

## Week 2 — Drift API + database. Days 8–14

### Step 2.1 🟥 Drift engine as a library (`api/sim/`)
- Pure NumPy functions: `run_drift(start, start_uncertainty, t0, hours, boat_type, n=5000, track=None) -> particles[t]`, `prob_grid(particles, cell_km=2)`, `apply_search(particles, weights, polygon, pod)`, `apply_sighting(...)`, `plan_search(...)`.
- Forcing comes from an interface: `HistoricalForcing` (for replays) and `ForecastForcing` (for live cases).
✅ `pytest api/tests` — tests cover: zero current + zero wind → particles stay put; uniform current moves the cloud by the right distance; searched area with POD 1 → probability inside becomes 0; total weight stays 1.
**Outcome (23 Dec 2026):** done. `api/sim/` holds the physics that `ml/` also uses. The AI correction is gridded to run fast enough (`ml/07_engine_check.py`); a 72 h, 5,000-particle run takes under 3 s and under 100 MB locally (`api/benchmark.py`).

### Step 2.2 🟥 FastAPI service (`api/main.py`)
Endpoints (JWT from Supabase verified with the project's JWT secret / JWKS):
- `POST /drift` {case_id} → queues a job, returns job id.
- `GET /drift/{id}` → status + GeoJSON probability cells + 50/90% outlines.
- `POST /search/plan` {case_id, teams[]} → areas + expected success.
- `POST /search/update` {case_id, sorties[], sightings[]} → new map.
- `GET /health`.
- A background worker thread inside the same process takes jobs from the Supabase `jobs` table (`FOR UPDATE SKIP LOCKED`).
✅ Local: `uvicorn` runs; `pytest` API tests pass; a 72 h, 5,000-particle job finishes in < 5 s locally. Peak RAM < 300 MB (`/usr/bin/time -v`).
**Outcome (23 Dec 2026):** done with jobs and cases **in memory**; the Postgres store moved to Step 2.3, because the tables do not exist yet. `searcher` may also call `POST /search/update`. Over 7 runs of `api/smoke.py` (made-up data, laptop) a 72 h AI job took 3.1–4.8 s (median 3.7) and a physics job 1.6–2.2 s; server peak 128–130 MB. Memory is read inside the server, as `/usr/bin/time` is not on Windows.

### Step 2.3 🟥 Supabase project
- Migrations in `supabase/migrations/`: enable PostGIS; tables from ARCHITECTURE §6; RLS policies per role; `jobs` table.
- Store **every** GPS fix of a trip (a `trip_fixes` table), not only the last one; mark which were taken while drifting.
- Write the Postgres version of `service/store.py` (claim jobs with `FOR UPDATE SKIP LOCKED`) and move drift results to Supabase Storage.
- Add team assignments, and **limit a `searcher` to their assigned cases** on `POST /search/update` (until then any searcher can report on any case).
- A `controller` can **withdraw** a wrong search report or sighting: a soft delete (who, when, why) kept in an audit log, and the map is rebuilt without it. A retry of a withdrawn report must not bring it back.
- Seed: ~15 Andhra/Odisha fishing harbours (Visakhapatnam, Kakinada, Nizampatnam, Machilipatnam, Paradip, Gopalpur, Puri, Dhamara, …), 20 demo boats, demo users for every role.
✅ An RLS test script proves: a `family` user can't read another boat's trip; a `searcher` sees only assigned sorties.
**Outcome (24 Dec 2026):** done. 8 migrations, 16 harbours, 20 made-up boats, 9 demo logins; 171 tests pass. Both checks also pass from outside, with real logins against Supabase's API. Over 7 runs of `api/smoke.py --supabase` (laptop to Mumbai, made-up forcing) a 72 h AI job took 4.1–4.7 s (median 4.5) and a physics job 2.7–3.5 s; server peak 155–157 MB.

### Step 2.4 🟥 Overdue alerts
- `pg_cron` every 5 min: trips with `now() > expected_return_at + grace` and status `at_sea` → status `overdue`, insert `alerts` rows, open a `case` with LKP = last fix (or the planned area polygon).
- Decide what happens for boats missing over 72 h (the engine runs physics only, with a warning).
- Edge Function `send-push` sends Web Push (VAPID keys in Supabase secrets) for new alerts; email backup via Supabase Auth's email is only for login, so alerts show in-app + push.
✅ Create a trip with return time 2 min ago → within ~5 min a case appears and a push reaches an Android phone.
**Outcome (24 Dec 2026):** done **except the Android phone check, which is open** (moved to Step 3.3). With grace 0, a case appeared 82 to 155 s after creating a late trip (3 runs). The push service accepted the overdue, cancelled and returned pushes 4.2, 0.4 and 0.4 s after their alerts (one run), and all three, after a direct test push, showed as pop-ups in desktop Chrome on Windows.

### Step 2.4b 🟥 Newer GPS fixes on an open case
- A newer fix updates an open case's starting point, and the controller always sees new fixes (a fix under power may mean the boat is fine, or far away).
✅ A fix sent after the case opened moves the next drift's start, and the controller is told of it.
**Outcome (24 Dec 2026):** done. On the live project (one run) a fix sent after the case opened moved the next drift's start from (17.4, 83.6) to (17.2, 83.9), and the push service accepted the controller's alert 1.1 s after it was made. It and the overdue push both showed as pop-ups in desktop Chrome on Windows.

### Step 2.5 🟥 Forecast forcing job (GitHub Actions)
- `.github/workflows/forcing.yml`, daily at a jittered time: fetch Copernicus global analysis-forecast currents (1/12°) and Open-Meteo wind (0.5°) for the box, save `forcing_latest.npz` (< 20 MB) to Supabase Storage; also ping Supabase (keeps it awake).
- Training wind is Copernicus (bias-corrected ERA5, 0.5°) and live wind is a forecast. Record that difference in the limits.
- The API loads the latest forcing at startup and every 6 h.
- The file must also hold **past** days, in the format of `sim/forcing.py`: a drift starts at the last fix, which may be days old, and the AI needs the 24 h before that.
- The job reads the Copernicus credentials from **GitHub Secrets**, never from the repo.
- Keep **at least 10 past days**: a drift may cover up to 240 h.
- **Clean up old drift results** before Storage fills (about 3 MB a run, 1 GB free): keep the latest 3 runs of each case and delete older files from the `drift-results` bucket. Never delete a case's latest finished run, which search updates use.
✅ A manual run (`workflow_dispatch`) uploads the file; `/health` shows the forcing date.

### Step 2.6 🟥 Deploy API (Render free now; Heroku Basic later)
- `render.yaml`: `plan: free`, Singapore, Python 3.12, one uvicorn worker. Values typed into the dashboard: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`. No card.
- Measure on the host: `api/benchmark.py`, whole jobs with `api/cloud_demo.py`, peak memory and the wake time.
- Later, when the GitHub Student Pack and Heroku credit are approved: one Heroku Basic dyno, EU, no add-ons (`Procfile`, `.python-version`, root `requirements.txt` are ready; see `docs/DECISIONS.md`).
✅ `https://<app>.onrender.com/health` OK; a drift job from the cloud completes; peak RAM < 450 MB.

**Outcome (25 Dec 2026):** live at `https://samudraraksha-api.onrender.com`, **Gate 2 approved**. Over 3 runs of `api/cloud_demo.py` (made-up cases, real forecast file, database in Mumbai) a 72 h physics job took 8.6 to 10.7 s (median 10.1) and an AI job 16.8 to 18.6 s (median 18.3), so the 5 s target is **missed on this host**. A wake after about 20 idle minutes took 28 s (one run). **Memory was not measured on Render:** the free plan shows no memory graph. On the laptop, loading the real forecast file and running both drifts peaked at 185 MB (one run), and the full server with the database in `api/smoke.py --supabase` at 194 MB (made-up forcing). `api/benchmark.py` was not run on the host.

🛑 **Gate 2:** demo the API from a script: open case → drift → plan → "searched, nothing found" → updated map. Akshat approves before the frontend starts.

---

## Week 3 — Website (the product). Days 15–21

### Step 3.0 🟥 Frontend design discussion (before ANY UI code) — ½ to 1 day
**No UI code** in this step. It is a design discussion:
1. **Who and where:** go through each role's screen and device (control room = laptop, big map, dense info; fisher/family = cheap Android phone, sunlight, big text, local language later; search team = phone, offline, one-hand use).
2. **Visual direction:** propose **3 distinct directions** in words, each with a name, mood, colour palette (hex codes), typography pairing (free Google Fonts), map style and 2–3 real-world references. For example:
   - "Coast Guard Ops": dark navy chart room, amber/orange alerts, monospace numbers, nautical-chart map.
   - "Harbour Daylight": warm off-white, deep sea-green, high contrast for sunlight, bold large type.
   - "Paper Chart": cream nautical-chart look, ink lines, red/blue annotations.
3. **Map styling:** sea colour, depth feel, how probability cells look (heat cells vs contour lines), how alerts and sightings are marked, light/dark.
4. **Key screens as wireframes:** control room, start-trip (phone), search-team (phone), case replay, `/proof`. Plain boxes in ASCII or simple static HTML, no styling yet.
5. **Design rules written down** in `docs/DESIGN.md`: palette, type scale, spacing, components list, icon set (e.g. Lucide or Phosphor), motion rules, accessibility (contrast ≥ 4.5:1, touch targets ≥ 44 px).
6. Build **one static HTML mockup of the control room** in the chosen direction. Akshat reviews it; iterate until he is happy.
🛑 **Gate 3.0:** Akshat picks a direction and approves `docs/DESIGN.md` + the mockup. Only then does Step 3.1 start, and every screen afterwards must follow DESIGN.md.

### Step 3.1 🟥 Next.js app + map
- `web/`: Next.js + TS + Tailwind + supabase-js + MapLibre + `pmtiles` protocol.
- PMTiles: our own coastline (Protomaps daily build) and sea depth (AWS Terrain Tiles), made by `web/scripts/build_tiles.py`, in the public Supabase bucket `map`. Supabase free takes files up to 50 MB, so the coast stops at zoom 9.
- Also built here: design system, four languages (Telugu, Odia and Hindi unreviewed), sign-in with role-based pages and an `admin` role, the typed drift API client, shared states, and a read-only demo control room.
✅ Map loads fast, coastline and harbours are visible, OSM attribution shown.
**Outcome (28 Dec 2026):** done on the laptop against the live Supabase project; not yet deployed (Step 4.1). Left for later: still maps that load only when near (3.9), the opening globe fly-in and the rest of the landing page (3.9).

### Step 3.2 🟥 Auth + role routing
Login and role-based home pages were built in Step 3.1. Left here: a demo-login panel ("Try as Control Room / Family / Searcher …") and a full check of every role.
✅ Each demo role lands on its own dashboard; direct URL to another role's page is blocked.
**Outcome (28 Dec 2026):** done. Sign-in by phone code for fisher, family and searcher was checked by hand, so the codes stay private. "Try as…" sets a demo pass, not a login. In a browser on the laptop, the 6 demo roles and all 7 real roles (email and password, live project) stayed on their own page; 30 browser tests, 58 unit tests and 33 live row-level security and Data API tests passed; sign-up is off. Five role pages are still placeholders.

### Step 3.3 🟥 Fisher + family screens
- Fisher: my boats, **start trip** (harbour, area drawn on map, crew, expected return; captures phone GPS while online), **end trip**, today's sea-risk card.
- Family: boat status timeline, "not back yet" button (opens a case early).
✅ The full trip flow works on a phone browser.
✅ Carried over from Step 2.4: a push for a late trip reaches a real Android phone. (Changed before the step started: a real iPhone, over a temporary HTTPS tunnel.)

**Outcome (29 Dec 2026):** done, with the phone check narrower than written. Against the live project, the whole flow (start, family view, back safe) passed in a phone-sized Chromium browser. On a real iPhone over a localtunnel address: a trip was started, one GPS fix was saved, and the overdue push (trip made late by hand, grace 0) appeared on the lock screen; the push service accepted it 6 s after the alert was made (one run). Tapping it opened the tunnel's password page. **Not tried on the iPhone:** "I'm back safe", the family's report, the screen after the password page and "Keep screen on". **No Android phone was tested.** 87 database tests, 99 web unit tests and 38 browser tests passed.

### Step 3.4 🟥 Control room (the main screen)
- Left: case list (overdue / searching / closed). Centre: map with probability heat-cells, 50/90% outlines, drift animation over time (slider 0–72 h), harbours, sorties, sightings. Right: case details, "Run drift", "Plan search" (teams form), "Mark searched", timeline.
- Realtime: new alerts, sorties and sightings appear without refresh (Supabase Realtime).
✅ Two browser windows: a searcher marks an area → the controller's map updates in < 3 s.
**Outcome (29 Dec 2026):** built. **3 s locally, ~4.3 s on Render free tier.** From the searcher's confirm to the controller's new areas took 2.43–2.95 s over 3 runs with the API on the laptop (same database). On Render it took 3.99–5.66 s (median 4.56, 10 runs) before the report endpoint stopped computing a map its sender does not use, and 4.03–5.09 s (median 4.33, 10 runs) after: no clear gain for the controller. The searcher's reply did get faster (median 4.04 → 2.35 s). Computing takes milliseconds; what is left is probably the database round trips between Singapore and Mumbai. The test is `web/e2e/control.spec.ts`. A small online team page was brought forward from Step 3.5.

### Step 3.5 🟥 Search team app (PWA, offline)
- Assigned area + suggested sweep route, "start/finish sweep" (records GPS track when available), "report sighting" (photo → Storage).
- Offline: Serwist service worker; pre-cache the app shell, the assigned area's tiles and the case data; queue actions in IndexedDB and sync when back online.
✅ In Chrome DevTools "Offline": the app opens, the map of the assigned area shows, a sighting is queued and syncs when you're back online.

**Outcome (29 Dec 2026):** built, not yet deployed. An automated Chromium test (`web/e2e/team-offline.spec.ts`, live project, drift API on the laptop) passed: with the network off the saved page opened, the zone map drew with no map requests, four reports (sighting, photo, sweep path, searched zone) waited through a reload and were each sent once when the network returned. For that one zone the saved map was 5.3 MB and all site storage 17.3 MB. 124 unit, 42 browser and 111 database tests passed. **Not done:** the DevTools check by hand, and any real phone (iPhone check moved to Step 4.1).

### Step 3.6 🟥 Replay mode (makes the demo real)
- "Replay a real buoy as a missing boat": pick a test-year buoy → the case starts at its position → run drift with **historical** forcing → after the run, reveal where the buoy actually went at +24/48/72 h.
✅ The replay shows the true position inside the 90% area for most test cases (matches EVALUATION.md).
**Outcome (30 Dec 2026):** built, not yet deployed. `/replay` plays back 6 real test buoys, computed on the laptop. On 200 test cases the true position was inside the 90% area in 95% at 24 h, 94% at 48 h and 88% at 72 h. The stricter rule fixed before the run (the 95% interval must hold Step 1.6's share) **failed at 24 h by over-coverage** (92–98% against 89%) and was accepted as it is; nothing was tuned on test data. Also done with this step: the first visit of a fisher went from 1.84 to 0.39 MB sent, a family's from 1.84 to 0.37 MB, a search team's from 1.85 to 0.86 MB.

### Step 3.7 🟦 Sea-risk card
- Waves are fetched here (moved from Step 2.5), for the harbour points only; the drift does not use them.
- From the forecast: max wave height, wind speed and gusts next 24 h at each harbour's offshore point. Thresholds written in `docs/DECISIONS.md` (e.g. DON'T GO if waves ≥ 2.5 m or wind ≥ 45 km/h). Clearly labelled "Not an official warning: check INCOIS / IMD", with links.
✅ Card shows for every harbour; the thresholds are unit-tested.

**Outcome (30 Dec 2026):** done, with the website not yet deployed (Step 4.1). The thresholds are unit-tested. On the live project all 16 harbours have a forecast, and in a browser on the laptop the card showed a level and both official links for each of them, from the two demo fishers' boats. One manually started run of the `sea-risk` workflow succeeded; no scheduled run had happened yet. The levels are not checked against measurements or incidents.

### Step 3.8 🟦 Public evaluation page
The `docs/EVALUATION.md` table + charts on `/proof`: AI vs circle vs current-only, area to find the buoy, calibration plot, honest limits.
**Outcome (30 Dec 2026):** built, not yet deployed. `/proof` is public and draws its numbers from `web/lib/proof/results.json`, written by `python ml/09_proof_data.py` from the saved test results (the test split was not re-run). A web test compares them with `docs/EVALUATION.md`. Calibration is shown as two measured levels (50% and 90%), not a curve. No mockup of this page existed, so its design has not been approved; the Telugu, Odia and Hindi wording is an unreviewed draft.
### Step 3.9 🟥 Landing page and its animations
- Build the public landing page from `design/final/index.html`, then add its full animations (the drift story growing with the scroll, section reveals, the moving currents) with Motion, within the rules in `docs/DESIGN.md`.
✅ Matches the approved design; 55+ frames a second while scrolling on a mid-range laptop; reduced motion stops everything.
**Outcome (30 Dec 2026):** built, not yet deployed. All sections of the mockup, with subtle motion only: Akshat asked on the day for no scroll-driven or large animation, so the drift story growing with the scroll and the moving currents were left out and are listed as extras in `docs/plans/step-3.9-animations.md`. The buoy panel uses the replay file written by `ml/08_replays.py` (16.5 km off at 48 h, engine cell outlines), not the mockup's design-script numbers (11.6 km). In Chrome on the laptop, two runs each at 1440 and 390 px averaged 88 to 144 frames a second while scrolling; the longest single stall was 118 ms. Not checked on a phone.
🛑 **Gate 3:** full click-through of all roles on the deployed site.
**Outcome (30 Dec 2026), on the laptop. The gate stays open:** the site is not deployed until Step 4.1, so these ran on the production build at `localhost` against the live Supabase project.

| Check | Result |
|---|---|
| Python tests | `ml` 86, `api` 200, design scripts 23, tile scripts 7, all passed |
| Database tests (live, rolled back) | 135 passed |
| Web unit tests | 176 passed |
| ruff, typecheck, ESLint, Prettier, production build | clean |
| Browser tests with a local drift API | 59 passed, 3 skipped (a download measurement run only on request) |
| Roles | every demo and real role stayed on its own page |
| Layout at 1440, 1024, 390, 360 | no sideways scroll; four faults found and fixed (link inside a link on `/proof`, replay play bar at 1024, two header buttons wrapping at 360, small "Home" link) |
| Secrets (tracked files, history, browser bundle) | none; the publishable Supabase key is in the bundle by design |
| AI attribution | none; one commit author |

Lighthouse (accessibility, best practices and SEO are 100 except best practices 96 on `/demo` laptop, from Chrome's cache error on map tile requests):

| Page | Performance, phone | Performance, laptop |
|---|---|---|
| `/` | 85 (was 56 before the hero map was made to wait for a touch) | 96 |
| `/proof` | 95 | 100 |
| `/replay` | 44 | 81 |
| `/signin` | 90 | 100 |
| `/demo` | 48 | 68 |

The 90 target is missed on `/` for phones and on the two map-first pages. There the map is the content, so it was not delayed or replaced to raise the score.

Still to do at this gate: the click-through on the deployed site, and the hand checks (a real iPhone among them).

**Fix round (30 Dec 2026), on the laptop.** On a phone the map of `/replay` and `/demo` now waits for the first touch or scroll, or 8 s. Lighthouse phone performance: `/replay` 44 → 91–92, `/demo` 43–48 → 88–89 (two runs each after). The map's work is put off, not removed. `/` read 82–85 over five runs (85 before). `npm audit`: nothing high or critical; 2 moderate (`semver` inside `@serwist/turbopack`, no fix available). 180 web unit tests and the 42 landing, replay, playback, smoke and role browser tests passed.

### Harbour officer and admin pages (30 Dec 2026)
- `/harbour`: today's boats of the officer's harbour, read only, on the existing access rules. Checked on the live project with a late demo trip, removed afterwards.
- `/admin`: users, boats and harbours on made-up data. A real admin account is told it is not switched on.
- **Applied to the live project (30 Dec 2026):** `supabase/migrations/20261230000200_admin_manage.sql` (admin reads and writes, disabling, control room phone). A person with a boat out or in an open case cannot be disabled, the admin role cannot be given, and a disabled account reads and writes none of its data and sees "This account is disabled". `20261230000300_hold_while_out.sql`, applied the same day, also refuses a role change or a new boat owner while that person or boat has an open trip or case. All 152 database tests passed against live. The screen still has to be connected to it, and adding a new login needs the Auth admin API on a server.

---

### Later 🟦 "My engine failed" / SOS
A fisher-side button that says the boat is in trouble before it is late. Not built: today only the family can report, and a web page sends it only with signal.

---

## Week 4 — Deploy, harden, tell the story. Days 22–28

### Step 4.1 🟥 Deploy web to Vercel (Hobby)
Env vars: Supabase URL + publishable key, API URL, Web Push public key. Add the Vercel domain to Supabase Auth redirect URLs and to Storage CORS.
Moving the drift API to another host changes `NEXT_PUBLIC_API_URL`. The value is built into the site, so change it in Vercel and then **redeploy**.
✅ Production URL works on a phone; Lighthouse PWA installable.
✅ Carried over from Step 3.5, on a real iPhone opened from the Home Screen: the team page opens in flight mode with its map, a sighting with a camera photo waits and is sent after the signal returns, a sweep records, and push alerts still arrive.
✅ Carried over from Step 3.6, same iPhone on weak mobile data: the fisher screen loads, "Start trip" shows its map, and after a site update the team page still opens in flight mode.

**Outcome (31 Dec 2026):** live at <https://samudraraksha.vercel.app>, server code in Mumbai, every push to `main` deploys. Only the four `NEXT_PUBLIC_` variables are set. Supabase's Site URL and redirect URLs point to it. No Storage CORS change was needed: the public map files already allow any address.
- **Checked without signing in:** smoke test (all passed except waking a sleeping drift server, see `docs/DECISIONS.md`), HTTPS, security headers, no secret patterns in the browser files of five public pages, the "No connection" page offline, and no installability errors in desktop Chromium. Lighthouse no longer has a PWA category, so Chrome's own check stands in for it.
- **Checked signed in:** the role tests (18 of 18, with all 7 demo accounts) and one full run (late demo boat, drift, plan, team offline, sweep and photo sighting, send on reconnect, control room). The test data was removed afterwards.
- **Lighthouse performance, one run each from the laptop:** `/` 97 mobile and 83 desktop; `/demo` 92 mobile and 73 desktop. Accessibility and best practices 100 on all four.

**Still open: iPhone checks, to be done after the API moves to Oracle**, so the server is always awake:
- [ ] The site opens on the phone and is added to the Home Screen from the new address.
- [ ] Alerts turned on again (they belong to one address), and a push alert arrives.
- [ ] Flight mode: the team page opens with its map.
- [ ] A camera photo sighting and a sweep made offline are sent when the signal returns.
- [ ] On weak mobile data the fisher screen loads and "Start trip" shows its map.
- [ ] After a site update the team page still opens in flight mode.
- [ ] The control room shows a team's report without being reloaded (the live test reloads it).

### Step 4.2 🟥 Cold-start + failure handling
- On the first page load, ping Render `/health`; if slow, show "Waking the drift engine (≈1 min)". Retry with backoff.
- Every API error is shown to the user in plain words; no silent failures.
✅ After 20 min idle, the first drift still succeeds, with the banner shown.

**Outcome (31 Dec 2026):** sign-in and the control room wake the server early, the notice shows above every tab, and failed loads say so. Tested with a fake sleeping server. The 20-minute idle check with a drift run was skipped, because the API is moving. **Still open:** on the live site a sleeping server may not wake within the app's wait (known limit, `docs/DECISIONS.md`); check again after the move.

### Step 4.3 🟥 Tests + CI
- GitHub Action on push: `pytest` (ml + api), `tsc --noEmit`, `eslint`, Playwright smoke test (login as controller → open demo case → run drift → map shows cells).
✅ CI green.

**Outcome (31 Dec 2026):** `.github/workflows/ci.yml` runs ruff, pytest, prettier, typecheck, ESLint, unit tests, the build and a browser smoke test on `/demo` and public pages. The "sign in, run drift" test stays run-by-hand, because it writes to the live database. Its commands passed in a clean clone on the laptop. CI is green on GitHub, with the repository variable `NEXT_PUBLIC_SUPABASE_URL` set for the map test.

### Step 4.4 🟥 Security pass
RLS for every table, service key only on Render/Actions, rate-limit `/drift` per user, file-type and size check on photo uploads, no secrets in git (`git log -p | grep -i key` check).
- Rotate the Supabase secret key, then update `.env`, the GitHub secret `SUPABASE_SECRET_KEY` and the API host.
✅ Checklist in `docs/DECISIONS.md` all ticked.

**Outcome (31 Dec 2026):** checklist in `docs/DECISIONS.md`, two items left for the dashboards and the live database tests.

### Step 4.5 🟥 README + demo video
- README: problem (Kerala's official death/missing numbers; phones lose signal 12–15 km out), what it does, architecture diagram, **evaluation table**, honest limits, how to run, credits (NOAA, Open-Meteo, Copernicus Marine currents and wind, OpenStreetMap/Protomaps, OpenDrift/USCG).
- 2–3 min demo video: overdue alert → drift map → plan → "nothing found" → map updates → replay reveals the true buoy position.
✅ Akshat can explain every number in the README.

### Step 4.6 🟦 Extras if time remains
Hindi/Telugu/Odia UI text · case replay timeline export (PDF) · response-time stats · Arabian Sea second region.

### Later (v2) 🟦 24 h calibration of the cell areas
The 90% area held 95% of test buoys at 24 h (Step 3.6). Study the 24 h width on **validation data only**: compare cell areas with ellipses on the same cases, and see how particle count, cell size and smoothing change coverage. Any change is chosen on validation, and the test split is not used to tune it.

🛑 **Final gate:** Akshat does a mock interview walkthrough (20-second pitch, architecture, the ML evaluation, the limits).

---

## Risk register
| Risk | Early sign | Fix |
|---|---|---|
| Buoy data download fails | Step 0.2 (a) | clouddrift → ERDDAP CSV |
| Open-Meteo daily call limit | 429 errors in the forecast job | Fewer points, coarser grid, cache |
| AI doesn't beat current + windage | Gate 1 | Simplify features, per-season model, or show the honest result; the product still works with physics |
| Render 512 MB exceeded | Step 2.6 metrics | Fewer particles (2,000), float32, load only the forcing window needed |
| Supabase paused | site errors after a quiet week | Daily Action pings it; unpause in the dashboard |
| iPhone push doesn't arrive | Step 2.4 | Needs "Add to Home Screen" (iOS 16.4+); in-app alerts still work |
| Running out of time | behind by Day 14 | Drop all 🟦 steps; replay mode + control room are the demo |

## What the final demo shows (3 minutes)
1. Fisher starts a trip from Kakinada → expected back 18:00.
2. 18:30: system marks the boat OVERDUE → family and control room get alerts.
3. Control room runs drift → probability map + 50/90% areas.
4. Plans a search for 2 boats → teams see their areas offline.
5. Team 1 marks "searched, nothing found" → map shifts live.
6. Replay mode: the same flow on a real test buoy → reveal its true position inside the 90% area.
7. `/proof` page: AI vs simpler methods on real buoys.
