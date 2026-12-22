# SamudraRaksha

A sea-safety platform for Indian fishermen: warn before they go out, raise an alert when a boat is
late, and show the Coast Guard where the drifting boat most likely is and where to search first.

**Status: in development.** The data sources have been checked; the models, API and website are not
built yet. Demo region: Andhra Pradesh and Odisha coast (Bay of Bengal).

## Honest limits

- Drift accuracy will be measured on **real NOAA drifting buoys**, not on real missing boats.
- Boat wind-push uses published **US Coast Guard leeway coefficients** (via OpenDrift's table), not
  measurements of Indian boats.
- Ocean currents for training are **daily means** (Copernicus GLORYS), so tides and short-lived
  motion are missing.
- Demo emergencies are **replays**.
- The sea-risk card is **not an official warning**. Check [INCOIS](https://incois.gov.in) and
  [IMD](https://mausam.imd.gov.in).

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
Drifter Program.

## License

[MIT](LICENSE) for this project's own code. `ml/OBJECTPROP.DAT` is a third-party table from
[OpenDrift](https://github.com/OpenDrift/opendrift) (US Coast Guard leeway coefficients) and keeps
its own terms.
