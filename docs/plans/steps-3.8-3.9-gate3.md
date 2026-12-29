# Steps 3.8, 3.9 and Gate 3: unattended run

## Context
Steps 3.1–3.7 are built. Missing before Week 4: the public accuracy page (`/proof`), the landing page below the hero, and the Gate 3 check. Akshat is away, so approving this plan is the "go" for all three parts, with no stops between them. First action after approval: copy this plan to `docs/plans/steps-3.8-3.9-gate3.md`.

## Limits
- Local commits only, after each part. His git identity, no AI attribution, hooks on. **No push.**
- No change to the live Supabase schema or settings, Render, or GitHub Actions/secrets. Nothing paid.
- Live-project tests may create and remove demo rows. I will not set `REPORT=1`: those runs leave permanent audit-log rows.
- If something fails twice, I note it, use the roadmap fallback and go on with the rest.

## Found while reading
1. **Gate 3 says "on the deployed site", but the site is deployed in Step 4.1.** I will run it on the production build on the laptop, against the live Supabase project. The gate stays open for the deployed click-through.
2. **No mockup of `/proof` exists.** It will follow `docs/DESIGN.md` and the landing page's proof section, and needs his eye.
3. **Roadmap 3.9 asks for more motion than his message** (scroll-driven drift story, moving currents). His message wins; I will update the roadmap line and offer the rest as extras.
4. **The mockup is English only; the app has four languages** and a test requires every key in all of them. New text gets Telugu, Odia and Hindi drafts marked unreviewed.
5. The mockup uses OpenFreeMap; the app uses its own tiles, so credits say Protomaps, as now.

## Part 1: Step 3.8, `/proof`
**Data**
- New `ml/09_proof_data.py`, with `ml/tests/test_proof_data.py`. It reads saved results only: `model_test.json`, `physics_test_coverage.json` and `replay_check.json` in `ml/data/`. It does **not** re-run the test split.
- It writes `web/lib/proof/results.json`. A web test compares those numbers with the tables in `docs/EVALUATION.md`.

**Page**: `web/app/proof/page.tsx`, `web/components/proof/`. Server-rendered inline SVG and HTML, no chart library. I load the `dataviz` skill first.
1. Main result: 938 km² against 4,674 (circle), 2,011 (current only), 1,908 (physics) and 1,632 (persistence), at 48 h on the same 26,652 cases from 66 buoys.
2. Median area at 24, 48 and 72 h per method, with 95% intervals.
3. Share of buoys found within 1,000, 2,000, 5,000 and 10,000 km².
4. Calibration: the 50% and 90% areas against the share really inside. Only these two levels were measured, so it shows points with intervals, not a curve.
5. Full table, as the text version of the charts.
6. Limits, equally visible:
   - buoys, not boats
   - past forcing, so live forecasts will do worse
   - **AI without a track failed Gate 1**
   - undrogued buoys with a track: 79% inside the 90% area at 24 h
   - the replay rule failed at 24 h
   - US Coast Guard leeway, not Indian boats
   - search chances never tested

**Wiring**: links from the landing page and `/replay`; `proof` added to the public paths in `web/proxy.ts`; `web/e2e/proof.spec.ts`.

**Close**: outcome in ROADMAP, section in `docs/LEARNING.md` with 3 interview questions, commits.

## Part 2: Step 3.9, landing page
**Data**: extend `web/scripts/build-demo-data.ts` to write a small `web/public/landing/landing.json` with the four areas and the buoy replay. The mockup's 1.2 MB file is not shipped. Hero and planner reuse `public/demo/drift.json`.

**Page**: `web/app/page.tsx` becomes a short composition of `web/components/landing/`:

| Section | Main reuse |
|---|---|
| Sticky header, phone section menu | `Brand`, `ButtonLink` |
| Hero with working control-room window | `SeaMap`, `driftAt`, `usePlayback` |
| 938 km², four areas to scale, bars, notes | `StillMap` |
| Sea-risk card, trip register, late alert | design tokens, `StillMap` |
| Family view: 4 languages, 3 states | mockup strings |
| Search planner with "Nothing found in A" | `after` plan in `drift.json` |
| Buoy proof with slider, link to `/proof` | `StillMap` |
| Closing call, footer | existing text |

- New `StillMap`: a `SeaMap` with `still`, plus an SVG overlay. It loads only when near, one at a time, never during a scroll. **One live map per page**, the hero, also loaded after the first paint.
- The current hero's "Replay a real buoy" link is not in the mockup, so it moves to the proof section.

**Motion**, all in `web/components/landing/motion.tsx` plus one marked CSS block. Removing that component and block leaves a complete static page. Uses `motion/mini` (about 3 kB).
- Sections fade and rise 16 px once; 938 counts up; bars grow; soft hover lift; smooth anchor scrolling; header shadow after scrolling.
- The server sends final numbers and visible content. Only things still below the screen are hidden, so no-JavaScript visitors and search engines see everything.
- Reduced motion: nothing runs, and changes during a visit are respected.
- The hero map opens settled at +48 h, with play and slider working.

**Animation note**: `docs/plans/step-3.9-animations.md` lists what was added, how to remove it, and three extras to choose from: opening globe fly-in, moving current particles on the art, drift cloud growing with the scroll.

**Checks**: compare with the mockup at 1440 and 390; frames a second while scrolling (55+); `web/e2e/landing.spec.ts` for controls, keyboard, reduced motion, no-JavaScript and map failure. Then ROADMAP, DESIGN.md, LEARNING.md, commits.

## Part 3: Gate 3
| Check | How |
|---|---|
| Unit | `pytest` in `ml` and `api`, mockup scripts, tile scripts, `vitest` |
| Database | `api/.venv/Scripts/python -m pytest supabase/tests` (live, rolled back) |
| Code quality | ruff, typecheck, ESLint, Prettier, production build |
| Browser | full Playwright suite with a local drift API, including live control room and offline team tests |
| Roles | every demo and real role on its own page, refused on the others |
| Layout | all public and demo screens at 1440, 1024, 390, 360: no sideways scroll, nothing cut, 44 px touch targets |
| Lighthouse | `/`, `/proof`, `/replay`, `/signin`, `/demo`, phone and laptop, error reporting off. Target 90+ performance, 95+ others; real scores reported either way |
| Secrets | scan of tracked files, git history and the built browser bundle |
| Attribution | all commit messages and tracked files |

- Fix what fails and re-run it. Skipped tests are listed as skipped, not passed.
- After the live tests, confirm no test trips are left behind.
- Commit any fixes and the Gate 3 results in ROADMAP.

## Decisions I will take unless told otherwise
- `/proof` is public and needs no sign-in.
- One added dependency: `motion`, already in the approved stack. Lighthouse runs through `npx` and is not added.
- Demo values and names stay exactly as in the mockup.

## Final report
What was built, every check with its numbers, decisions, weak spots, landing screenshots at 1440 and 390, and the hand-check list: real iPhone, native-speaker check of the drafts, his eye on `/proof`, the deployed click-through after 4.1, and the push.

## Part 4: harbour and admin pages (added on approval, after Gate 3)
- `/harbour` from `design/final/harbour.html`: read-only, the officer's own harbour's boats, using only the access rules that exist. No new rules.
- `/admin` from `design/final/admin.html`: if it needs new database rules, write the migration and rolled-back tests, build the screen on demo data, and apply nothing live.
- Run the Gate 3 checks that these two pages touch again.
- On approval he also said: never stop or ask; skip what needs him and report it.
