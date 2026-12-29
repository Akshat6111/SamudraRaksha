# SamudraRaksha

A sea-safety platform for Indian fishermen: warn before they go out, raise an alert when a boat is
late, and show the Coast Guard where the drifting boat most likely is and where to search first.

**Status: in development.** The drift models are built and tested
([results](docs/EVALUATION.md)); the API and website are not built yet. Demo region: Andhra Pradesh and Odisha coast (Bay of Bengal).

## Sign-in (planned, not built yet)

The landing page offers "Try the live demo" (the control room with demo data, no login) and
"Sign in". There is no role picker: after sign-in the app sends each user to their own screen by
role (fisherman to the phone app, family to the family view, harbour officer to the harbour page,
control officer to the control room).

## Honest limits

- Drift accuracy will be measured on **real NOAA drifting buoys**, not on real missing boats.
- Boat wind-push uses published **US Coast Guard leeway coefficients** (via OpenDrift's table), not
  measurements of Indian boats.
- Ocean currents for training are **daily means** (Copernicus GLORYS), so tides and short-lived
  motion are missing.
- Demo emergencies are **replays**.
- The sea-risk card is **not an official warning**. Check [INCOIS](https://incois.gov.in) and
  [IMD](https://mausam.imd.gov.in).

## Future work (v2)

On the 2019–2021 test buoys the AI model without drift history did not clearly beat physics
(48 h median search area 1,876 against 1,906 km²), so the product will use physics alone in that
case. To try next:

- Train the no-track model on buoys from the whole Indian Ocean.
- Retry distance to coast and sea depth as features. They cut the validation area by 1.7%, short of
  the 2% needed to stay.
- Use hourly SMOC currents, which include tides and Stokes drift.
- Test only on fresh buoys that none of this work has touched (2023–2025 or newer). The 2019–2021
  test buoys have now been used.

## Layout

| Folder | Contents |
|---|---|
| `docs/` | Roadmap, architecture, decisions, evaluation |
| `phase0/` | Data access check |
| `ml/` | Data download, features, models, evaluation (Python) |
| `api/` | Drift and search service (FastAPI) |
| `web/` | Web app (Next.js) |
| `supabase/` | Database migrations, seed data, edge functions |

## Data credits

Ocean currents and wind: E.U. Copernicus Marine Service Information. Drifting buoys: NOAA Global
Drifter Program. Sea-risk forecast: [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), from
ECMWF, NOAA and Météo-France (E.U. Copernicus Marine Service Information) models. Coastline for the
sea points: Natural Earth.

## License

[MIT](LICENSE) for this project's own code. `api/sim/OBJECTPROP.DAT` is a third-party table from
[OpenDrift](https://github.com/OpenDrift/opendrift) (US Coast Guard leeway coefficients) and keeps
its own terms.
