# Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-21 | Trip register + automatic overdue alert instead of at-sea check-ins | Phones lose signal ~12–15 km from shore; fishermen go much further |
| 2026-12-21 | Demo region: Andhra Pradesh + Odisha (Bay of Bengal) | Recent real cases; good buoy coverage |
| 2026-12-21 | Evaluate drift on real NOAA buoys; boat leeway from USCG coefficients | No public data of real missing-boat drift exists |
| 2026-12-21 | Render free for the drift API, not Hugging Face Spaces | Docker Spaces now need a paid plan for new accounts |
| 2026-12-21 | Email/password login, no SMS OTP | SMS costs money |
| 2026-12-22 | Historical currents from Copernicus SMOC (hourly) instead of Open-Meteo; Open-Meteo only for live forecasts; windowed downloads around buoy segments | Open-Meteo Marine returned empty current history for every date before 2026-01-01 (checked 2022–2025, several points, `models=meteofrance_currents`), while forecasts work. Copernicus has no daily call quota and SMOC is built for drift (currents + tide + Stokes). Full box 2021–2025 would be ~8.2 GB of files and ~100 GB read, so windows are used |
| 2026-12-22 | Buoys: hourly 2005 – Oct 2022 as the main set, 6-hourly Nov 2022 – 2025 as a separate extra file | NOAA's hourly product ends Oct 2022; the 6-hourly one has only a few box buoys after 2022 |
| 2026-12-22 | Prefer GLORYS daily currents for all training years; SMOC only as a comparison on Nov 2020 – Dec 2021 (to be confirmed with numbers in Step 1.3) | SMOC overlaps the hourly box data only Nov 2020 – Dec 2021; one source keeps training consistent |
| 2026-12-22 | NOAA's 1970-01-01 drogue-loss date means undrogued; a missing date means drogued | Matches NOAA's per-row `drogue_status` on every row of both files |
| 2026-12-22 | Confirmed GLORYS daily as the current source for all years | Overlap with SMOC (Dec 2020 – Dec 2021, 4,029 buoy-hours, 7 buoys): vector RMSE against buoy velocity 0.326 m/s for GLORYS and 0.304 for SMOC, difference 95% interval −0.056 to +0.051 (resampled by buoy). With a fitted wind fraction: 0.307 and 0.304, interval −0.053 to +0.021. No clear difference on this small sample, and only GLORYS covers all years |
| 2026-12-22 | Historical wind from Copernicus instead of Open-Meteo ERA5 | Open-Meteo counts each location and each 14 days as a call: about 174,000 calls (22 days) for the 0.5° grid. Copernicus has no quota. Against Open-Meteo ERA5 (20,160 values, 10 points): vector RMSE 1.09 m/s on a mean speed of 5.9 m/s, speed bias +0.02 m/s. The 0.25° and 0.125° products agree on 2007 buoy positions (RMSE 0.53 m/s, correlation 0.997 or better) |
| 2026-12-22 | Download the whole padded box once, not a window per buoy segment | Windows would re-read the same server chunks: about 29 GB against 1.1 GB for the box (estimates from sampled chunk sizes) |
| 2026-12-22 | A GLORYS daily mean is placed at 12:00 of its date | The product manual could not be fetched, so tested on 138,047 smoothed buoy rows: RMSE 0.2458 m/s at 12:00, 0.2479 at 00:00, 0.2508 at 24:00. A small but consistent minimum at 12:00 |
| 2026-12-22 | Drop hourly rows that need more than 3 m/s from the row before, rebuild the tracks and repeat | Bad satellite fixes (more than 10.8 km in an hour). Removing one can leave its neighbour too fast: 104, 44 and 6 rows on three passes. All 364 buoys stay; 844,673 hours become 844,634 |
| 2026-12-22 | Rows with `gap_h > 3` stay inside tracks but never serve as a case's start or truth position. `gap_h` is the time between the fixes before and after a row, not the distance to the nearest fix | 1.0% of rows, gaps up to 12 h. A straight line across 12 h is off by 1.3 km (median) or 3.4 km (95th percentile) at its middle, against a median 24 h drift of 21 km. Cases lost: 3,297 of 132,586, against 8,246 if the rows were removed and tracks split |
| 2026-12-22 | Split: train 2005–2015, validation 2016–2018, test 2019–2021; a buoy goes to the latest split it reaches. No separate "hard" test | 2020–2021 alone has 26 test buoys, 5 of them giving 59% of cases. 2018 alone would give 12 validation buoys. The buoy rule drops 11,108 cases and makes every test buoy unseen, so the main test is the hard test |
| 2026-12-23 | Two windage baselines: one fraction (3a) and one per drogue state (3b) | Train is 52% drogued and test 79%, and the AI gets the drogue flag. A single fraction would let it win by learning only that difference |
| 2026-12-23 | Area to contain the truth = π × error², median and 90th percentile; baselines are one path each | A point forecast is searched outward from its centre. Calibrated 50%/90% coverage belongs to Step 1.6 |
| 2026-12-23 | Gate 1 (median area, 48 h, paired interval excluding 0): the no-track model must beat 3b on all test cases; the with-track model must beat both 3b and persistence on the cases with a past track | A missing boat may have no track, so the no-track model has to stand on its own. Persistence needs 1,632 km² against 1,908 for 3b on the 26,652 cases with a track (difference −275, interval −489 to −2) |
| 2026-12-23 | Step 1.6 will test the GLORYS current near 15 m depth as a feature for drogued buoys, judged on the validation years | Their fitted wind fraction on the surface current is −0.30% (interval −0.41 to −0.20). A drogue follows water near 15 m, so a depth mismatch is a likely but untested cause |
| 2026-12-23 | The no-track model is the default for a missing boat | A boat's recent fixes are usually from motoring, and the with-track model learned from drifting buoys |
| 2026-12-23 | Use the with-track model only when the fixes taken while drifting (for example from a satellite transponder) span at least 24 h, first to last | Its inputs are the mean drift and the current + windage error over 24 h; two fixes close together are not enough |
| 2026-12-23 | Step 2.3 stores every GPS fix, not only the last | Without earlier fixes the with-track model can never be used |
| 2026-12-23 | Live current comes from the Copernicus global analysis-forecast, not Open-Meteo | Closer to the GLORYS training current: vector RMSE 0.230 against 0.258 m/s, 19 points, 1,596 point-days in 2026 (`ml/check_live_current.py`). Archived values, not forecasts days ahead |
| 2026-12-23 | No-track model unchanged after a second round: Stokes drift, 6 h and 12 h smoothed targets, and coast distance with depth were all dropped | On validation the 48 h median area was 2,218, 2,226, 2,226 and 2,184 km² against 2,222. A change had to reach 2,178 (2% less) and lower the velocity error (`ml/04c_round2.py`) |
| 2026-12-23 | Step 1.6 test result: the no-track model **fails** Gate 1; the with-track model passes both conditions | 48 h median area on 2019–2021. No-track 1,876 against 1,906 km² for 3b (difference −30, interval −108 to +53). With-track 938 against 1,908 (3b) and 1,632 (persistence). One run, models from commit 535a8a9. Decision on what to use and publish is pending at Gate 1 |
| 2026-12-23 | Gate 1: with no drift history, use physics only (current + wind push); use the AI only with fixes spanning at least 24 h taken while drifting. Replaces "the no-track model is the default" | No-track did not beat 3b on the test split, and in the demo box it did slightly worse (1,712 against 1,577 km² at 48 h). The model files are kept so the evaluation can be rerun |
| 2026-12-23 | Step 1.7: boat leeway replaces the buoy wind push, drawn per particle as OpenDrift does; half drift left, half right, each switching with probability 0.04 per hour. A switch mirrors the whole sideways velocity (OpenDrift flips only its slope) | The side is unknown. 0.04 is OpenDrift's default. In one example case the fishing boat's 48 h 90% area is 12,404 km² with switching and 14,600 without (`ml/leeway_demo.py`) |
| 2026-12-23 | The AI correction may be used with boat leeway when 24 h of drifting fixes exist. Its track inputs are first made buoy-equivalent: the boat's average extra wind push over the past day is removed | Adding leeway on top of raw inputs counts it twice. A rule fixed beforehand passed on validation years (`ml/06_boat_leeway.py`): drogued-trained model on undrogued buoys, and semi-synthetic boats of all three types. **Not tested on a real boat** |
| 2026-12-23 | Physics-only noise: 0.158 m/s with 96 h memory, fitted on undrogued validation buoys; boat leeway spread is added on top | Physics is the default mode and had no fitted noise. Its 90% area held the buoy in 88%, 90% and 92% of cases at 24, 48 and 72 h. Boat areas may be a little too large, since the leeway spread may already include some current error |
| 2026-12-23 | Search areas come from the most probable 2 km cells, not from an ellipse | A boat's cloud can split left and right of the wind |
| 2026-12-23 | Physics-only noise kept unchanged after its one test run | On test buoys the 90% area held the buoy in 92%, 93% and 94% of all cases and 88%, 91% and 92% of undrogued cases at 24, 48 and 72 h (`ml/06_physics_noise.py --test-coverage`). Buoys, not boats |
| 2026-12-23 | One copy of the physics in `api/sim/`; `ml/` imports it | A second copy could drift away from the evaluated one. Positions on 200 validation cases were bit-for-bit identical after the move |
| 2026-12-23 | The AI correction is computed on a 1/12° grid once an hour and interpolated | Per particle it cost about 77 CPU-seconds a run. Rule fixed beforehand (centre < 1 km, 90% area < 2%, medians at 48 h) passed on 48 validation cases: 0.07 km and 0.06% (`ml/07_engine_check.py`). 5,000 particles are kept |
| 2026-12-23 | Only the latest unbroken run of drifting fixes can feed the AI | If the boat motored in between, the 24 h before is not all drift |
| 2026-12-23 | Over 72 h: physics only with a "not evaluated beyond 72 h" warning | Nothing longer was evaluated. Final behaviour in Step 2.4 |
| 2026-12-23 | Likely API host: Heroku Basic (Student Pack credit), Render free as backup; the engine has nothing host-specific | Always on, so no cold start. Before Step 2.6: check whether a card is required and what happens when the credit ends |
| 2026-12-23 | Step 2.2 keeps jobs and cases in memory behind a `Store` interface; Postgres comes in Step 2.3 | No tables or local Postgres yet. The `SKIP LOCKED` claim is unproven until then |
| 2026-12-23 | `searcher` may post searches and sightings, nothing else | The people on the water are the ones who know an area was searched. Limited to assigned cases once assignments exist (2.3) |
| 2026-12-23 | Particle paths are saved and weights rebuilt from all evidence | Forcing changes daily, so a rerun would move the map for reasons unrelated to the search. Rebuilding cannot count a report twice |
| 2026-12-23 | A report that cannot be applied (outside the run, or removing all probability) is refused and not saved | A silent skip would let the control room think the map includes it |
| 2026-12-24 | One `jobs` table, no `drift_runs`; no `last_fix` column on `trips` | Each would be a second copy that could disagree. The result file is named by the job id, and the last fix is read from `trip_fixes` |
| 2026-12-24 | Field reports are written only through the API; families and fishers do not see them | Each report must be checked against the map, and an unconfirmed debris report should not reach a family through an app |
| 2026-12-24 | Withdrawal is a soft delete logged by a database trigger into an append-only table | The log cannot be skipped by a code path. Whoever holds the database password can still disable the trigger |
| 2026-12-24 | Drift runs are saved uncompressed (about 3 MB) | Compression saved 0.9 MB but cost 0.3 s, and one of 7 runs on Supabase missed the 5 s target. 1 GB holds about 330 runs; old ones are not yet deleted |
| 2026-12-24 | An idle worker asks the database every 5 s, and is woken at once by a new request | 0.5 s polling would use a large part of the free egress |
| 2026-12-24 | Database tests run on the one Supabase project, with their own job kind | No Docker or local Postgres. RLS tests are rolled back; other tests remove what they make |
| 2026-12-24 | A late boat with no GPS fix drifts from a random hour between departure and expected return | Nobody knows when it began to drift. An assumption, not evaluated |
| 2026-12-24 | Over 72 h stays physics only with the warning; a live case's default run reaches the present, up to 240 h | A fixed 72 h map of a boat missing 4 days would silently end a day ago |
| 2026-12-24 | The overdue trigger is on the trip's status, not inside the scheduled job | A manual escalation gets the same case and alerts |
| 2026-12-24 | A returned or cancelled trip does not close its case; a cancelled one keeps taking GPS fixes while the case is open | A wrong tap, or a boat still at sea, must not end a search. The controller closes it |
| 2026-12-24 | `send-push` accepts only its own token, not the project's secret key | The database can read a queued request, so the token can do nothing but send alerts already queued |
| 2026-12-24 | Push is requested when alerts are made, with the 5-minute check as the retry | Waiting for the check took 297 and 298 s; at once took 0.4 to 4.2 s (one run each) |
| 2026-12-24 | Web Push library `@negrel/webpush` 0.5.0 | `npm:web-push` is reported to fail on this runtime. Its author says it has had no expert security review |
| 2026-12-24 | A newer fix moves an open case's start, also when the boat is under power | It is the latest known position. The drift warns that such a boat probably moved on |
| 2026-12-24 | New positions alert controllers at most every 30 minutes per case, at once for the first drifting fix; no automatic re-run | Phones send often. Replacing a map unasked could confuse a search in progress |
| 2026-12-24 | The forcing file holds 14 past days and 6 ahead | Covers a 240 h drift and a 72 h drift from today if the job misses about 3 days |
| 2026-12-24 | Live wind is Open-Meteo `ecmwf_ifs025` on the 0.5° training grid | ERA5, behind the training wind, is also an ECMWF model. Not compared with the training wind |
| 2026-12-24 | Waves move from the daily job to Step 3.7 | Only the sea-risk card uses them, and it needs harbour points, not a grid |
| 2026-12-24 | Keep the latest 3 finished runs of each case; delete the rest after a day, through the Storage API | Search updates use only the latest. The database names the files, so the rule is tested where the jobs are |
| 2026-12-25 | Render free (Singapore) runs the API for now. Switch to one Heroku Basic dyno, EU, no add-ons, once the GitHub Student Pack and its Heroku credit are approved | The Pack is applied for but not verified, so there is no credit and Akshat will not pay. Render free is $0 but sleeps after 15 min idle and has 0.1 CPU. The Heroku files (`Procfile`, `.python-version`, root `requirements.txt`) are ready but unused and untried |
| 2026-12-25 | When switching: Basic is at most $7 a month, inside the student credit of $13 a month for 24 months, and needs a card on file. Set a date to review billing before the 24 months end | After that, or above the credit, the card is charged; unused credit does not carry over |
| 2026-12-25 | Accept 72 h jobs of about 10 s (physics) and 18 s (AI) on Render free, with 5,000 particles; use the laptop's memory figure (194 MB peak) for the 450 MB check | A search lasts hours, and fewer particles would need a new accuracy check. Render free shows no memory graph, so memory on the host is not measured |
| 2026-12-28 | Map files are our own PMTiles, coastline only to zoom 9 | Zoom 10 was 51 MB, over Supabase free's 50 MB per file |
| 2026-12-28 | MapLibre GL 6, not the mockups' 5.24.2 | Current version; the map looks the same |
| 2026-12-28 | Sign-in by role moved from Step 3.2 into 3.1; an `admin` role with no access to other people's data | Protected pages needed it now |
| 2026-12-28 | Phone sign-in uses Supabase test numbers | Real SMS needs a paid provider |
| 2026-12-28 | Demo control room is read-only, with made-up boats and no Supabase or API calls | Anyone can open it without an account |
| 2026-12-28 | The API allows 10 s of clock difference when checking sign-in tokens | A laptop 1–2 s behind had its new token refused |
| 2026-12-28 | Demo outlines are smoothed for drawing: largest patch only, averaged over neighbouring hours, scaled back to that patch's area, and the 90% one widened to hold the 50% one | The raw grid contours grew hooks that came and went. Drawn against raw contour area (`web/public/demo/drift.json` against `design/final/data/`, medians): 50% 1.00, 90% 1.08 (AI) and 1.13 (physics). The shape is for reading, not for planning; the km² figures are the engine's. The live map in Step 3.4 needs its own decision |
| 2026-12-28 | "Try as…" sets a demo pass (an httpOnly cookie naming a role), not a Supabase login. Demo screens show made-up data only, so Steps 3.3 to 3.5 each need a made-up version | A real demo login would put a working token in the visitor's browser, which could change live data or the shared password. No password or code is stored in the web app |
| 2026-12-28 | A forged demo pass is accepted on purpose | It opens only what the sign-in screen already offers; database and API access are unchanged |
| 2026-12-28 | A real sign-in deletes the demo pass | Signing out must not drop someone back into the demo |
| 2026-12-29 | A family report before the due time opens a `family_concern` case and leaves the trip `at_sea` | Nobody should be told a boat is late when it is not |
| 2026-12-29 | Real users see no sea-risk level until Step 3.7, only INCOIS and IMD links | No invented values on real screens |
| 2026-12-29 | The family's call button dials Coast Guard 1554; in the demo it dials nothing | 1554 is the Coast Guard's search and rescue number |
| 2026-12-29 | The browser reaches the drift API through `/drift-api` (a route handler with a list of allowed calls, not a rewrite) | The site's address can change without CORS changes, and it is not an open proxy |
| 2026-12-29 | Signing out removes this phone's push subscription | The next person on a shared phone must not get another family's alerts |
| 2026-12-29 | The phone check used an iPhone over localtunnel; Cloudflare's quick tunnel was dropped | Both Cloudflare addresses never appeared in DNS. The tunnel was only for the test and is stopped |
| 2026-12-29 | The live map draws the engine's exact cell areas (the demo stays smoothed) | A planning map must not show water the engine did not choose |
| 2026-12-29 | Area frames are hourly up to 72 h and every 6 h beyond | A 240 h run hourly was 42 MB |
| 2026-12-29 | Closing a case also ends the trip and alerts everyone told it was late; a cancelled family-concern case on a boat that is not late sends nothing | Nobody was told it was late |
| 2026-12-29 | A small online `/team` page came with Step 3.4; offline use, GPS track and photo sightings stay in 3.5 | The controller's 3 s check needs a real searcher |
| 2026-12-29 | A live search plan is for the hour on the slider | The controller chooses when the teams will be there |
| 2026-12-29 | Offline uses one Serwist worker (`@serwist/turbopack`) that also handles push | Two workers cannot share the site's scope |
| 2026-12-29 | Only the map byte ranges for one zone are saved, and the map cannot be panned past them | The full files are about 60 MB; a missing tile would look like land |
| 2026-12-29 | Reports are sent only while the page is open; no Background Sync | iPhones do not support it, and one behaviour everywhere is easier to explain |
| 2026-12-29 | A refused report is never deleted; the searcher retries it or marks it as told by radio | A search report must not vanish silently |
| 2026-12-29 | A sweep path is drawn but does not change the drift map; only an explicit "nothing found" over the whole zone does | A recorded path does not show what was actually seen |
| 2026-12-29 | "Found the boat" sends a boat sighting, and the text names only the control room | The family is not told automatically, so the screen must not say so |
| 2026-12-29 | Signing out keeps unsent reports on the phone | Losing a report is worse than leaving it, hidden, for that person's next sign-in |
| 2026-12-29 | Browser tests run one at a time | The live tests share demo boats and the searcher account |
| 2026-12-30 | The service worker keeps only the "No connection" page; a search team saves its own screen's files with its zone | Every phone was downloading every built file (1.5 MB sent on top of the page) |
| 2026-12-30 | The team's screen is not split into separate downloads | Splitting it gained nothing when measured |
| 2026-12-30 | A fisher's map library is downloaded when a map is first shown | 0.43 MB that a first visit does not need; if it cannot be had, the screen says the map is unavailable |
| 2026-12-30 | The replay is planned as a public page of real buoys, computed ahead on the laptop | A made-up buoy proves nothing, and Render has no past sea data |
| 2026-12-30 | The replay check's 24 h failure is recorded as it is; nothing was re-run or tuned | The rule was fixed before the run |
| 2026-12-30 | The replay check's 24 h failure (over-coverage, 95% against 89%) is accepted as it is | The area is too wide, not too narrow; tuning on test data would spoil the test. Studied later on validation data |
| 2026-12-30 | Replayed buoys are moved by the buoy's own wind push, not a boat's leeway | It is what was evaluated, and these are buoys |
| 2026-12-30 | Sea-risk card: DANGER at waves 2.5 m or wind or gusts 45 km/h, CAREFUL at 1.25 m or 36 km/h, for the worst hour of the next 24 (see "Sea-risk thresholds" below) | Stricter than the official fishermen warning on purpose |
| 2026-12-30 | Values are rounded up to what the screen shows before they are compared | A shown figure never contradicts the level, and the error is on the cautious side |
| 2026-12-30 | A forecast older than 12 hours, not covering the next 24, or with any hour missing gives no level, only the INCOIS and IMD links | No level is better than a wrong SAFE |
| 2026-12-30 | Each hour keeps the higher of two models (ECMWF WAM and Météo-France for waves, ECMWF IFS and NOAA GFS for wind) at points about 10, 25 and 50 km off the coast | Harbour points are town centres, and water next to the coast reads calm |
| 2026-12-30 | If any point of any harbour is missing or unbelievable, the job saves nothing | All harbours or none; old rows age out after 12 hours |
| 2026-12-30 | The sea forecast is a new table that only the job writes, filled every 6 hours by its own workflow | The website decides the level, so the age check also works while a page stays open |
| 2026-12-30 | The thresholds are one JSON file, `web/lib/sea/thresholds.json`, read by the website and by the job's dry-run table | One place to change; both are tested on the same cases |
| 2026-12-30 | The real card says "Not an official warning" inside the coloured panel as well as with the links | On a small phone the links are below the first screen |
| 2026-12-31 | `POST /drift` is limited to 10 runs per account in 10 minutes, and 60 for the shared demo logins (`demo-*@example.com`) | Demo logins are shared by many visitors. Counting per visitor would rely on a forwarded address, which anyone calling Render directly can fake |
| 2026-12-31 | No full content-security policy yet; only `frame-ancestors 'none'` | A wrong policy stops the map's workers and tiles; it needs testing on the deployed site |
| 2026-12-31 | The site is on Vercel Hobby with its server code in Mumbai (`bom1`), only `main` deploys, and Node is pinned to 22 | Next to the database; the laptop and CI use Node 22 |
| 2026-12-31 | Planned, not done: move the drift API from Render to Oracle Cloud Always Free, Mumbai (`ap-mumbai-1`). This replaces the Heroku plan above. The new address changes `NEXT_PUBLIC_API_URL`, so set it in Vercel and **redeploy** | Same city as the database, no monthly charge and no sleeping expected. The account is being set up; the move is planned after Vercel, with HTTPS on the new host because sign-in tokens pass to it |
| 2026-12-31 | The 20-minute cold-start check on Render was not run | The API is planned to leave Render, so the result would not carry over |
| 2026-12-31 | **Known limit:** the live site may not wake a sleeping drift server; left for the Oracle move | After 17 idle minutes, 12 calls through the site over about 100 s all got 502, as did one direct call; a direct call 16 s later answered after 23 s. The app waits 90 s, so a drift can fail after a quiet spell. Cause not found. Before a demo, open the API's `/live` address a few minutes early |

## Sea-risk thresholds (Step 3.7)

| Level | Waves (significant height) | Wind or gust |
|---|---|---|
| DANGER | 2.5 m or more | 45 km/h or more |
| CAREFUL | 1.25 m or more | 36 km/h or more |
| SAFE | below both | below both |

What is official, checked by Akshat in IMD's [FAQ](https://rsmcnewdelhi.imd.gov.in/images/pdf/faq.pdf)
and [terminology](https://rsmcnewdelhi.imd.gov.in/images/pdf/terminology.pdf) PDFs on 30 Dec 2026:

- IMD warns fishermen when wind is expected above 45 km/h, or the sea is "very rough" (waves 4 m
  or more).
- IMD's sea terms: "moderate" is 1.25 to 2.5 m, "rough" is 2.5 to 4.0 m.
- IMD's "squally" description uses gusty wind above 20 knots, written as 36 km/h.

What is our own choice, not an official level:

- **DANGER at 2.5 m**, where IMD's "rough" starts, not at 4 m: our users have small boats.
- **45 km/h applied to gusts** as well as to wind.
- **CAREFUL as a level.** IMD gives no "careful" or "safe" level for fishermen.

Reported in a research paper, **not verified and not official**: an
[INCOIS small-vessel paper](https://www.tandfonline.com/doi/full/10.1080/1755876X.2020.1846267) is
reported to give a wave alert at 3 m and a warning at 3.5 m. INCOIS also has a boat-size index;
we found no cut-off numbers for it and do not copy it.

**The card does not include** official or cyclone warnings, lightning, sudden squalls, fog or the
harbour mouth. No free official warnings feed was found. The thresholds have not been tested
against incidents at sea, and the forecasts have not been checked against measurements here.

## Security checklist (Step 4.4)

Checked on the night of 30 Dec 2026. A box is ticked only if it was checked then.

- [x] Row-level security is on for all 18 public tables of the live database (read-only query).
- [x] The photo bucket takes only JPEG up to 2 MB; `sightings`, `forcing` and `drift-results` are private, `map` is public map files only.
- [x] No secret from `.env` is in git history or in the built browser files. No env file except the two examples was ever committed. (`VAPID_SUBJECT` is in history on purpose: a public web address written in `scripts/push_setup.py`.)
- [x] The leaked Supabase secret key was replaced and the legacy keys disabled (Step A).
- [x] `POST /drift` is rate limited (tests in `api/tests/test_api.py`). **Live only after a push redeploys Render.**
- [x] Security headers: no framing, no type sniffing, referrer policy, camera and location for this site only (`web/e2e/smoke.spec.ts`). Checked on the live site on 31 Dec 2026.
- [x] `npm audit`: nothing high or critical; 2 moderate (`semver` inside `@serwist/turbopack`, no fix available).
- [ ] The secret key is set only where it is needed: look at the Render, GitHub and Vercel settings. Vercel must never get it. (Vercel checked on 31 Dec 2026: only the four `NEXT_PUBLIC_` variables. Render and GitHub still to be looked at.)
- [ ] Run the live database tests again (`supabase/tests`, `api/tests/test_postgres_*.py`); they write rows, so they were not run.

Known limits: the drift limit is kept in memory, so a restart clears it; other API calls are not limited; there is no full content-security policy.
