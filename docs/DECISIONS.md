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
