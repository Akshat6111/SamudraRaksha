# Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-21 | Trip register + automatic overdue alert instead of at-sea check-ins | Phones lose signal ~12–15 km from shore; fishermen go much further |
| 2026-12-21 | Demo region: Andhra Pradesh + Odisha (Bay of Bengal) | Recent real cases; good buoy coverage |
| 2026-12-21 | Evaluate drift on real NOAA buoys; boat leeway from USCG coefficients | No public data of real missing-boat drift exists |
| 2026-12-21 | Render free for the drift API, not Hugging Face Spaces | Docker Spaces now need a paid plan for new accounts |
| 2026-12-21 | Email/password login, no SMS OTP | SMS costs money |
| 2026-12-22 | Historical currents from Copernicus SMOC (hourly) instead of Open-Meteo; Open-Meteo only for live forecasts; windowed downloads around buoy segments | Open-Meteo Marine returned empty current history for every date before 2026-01-01 (checked 2022–2025, several points, `models=meteofrance_currents`), while forecasts work. Copernicus has no daily call quota and SMOC is built for drift (currents + tide + Stokes). Full box 2021–2025 would be ~8.2 GB of files and ~100 GB read, so windows are used |
